const TOKEN_HUB_AUTH_SETTING_KEY: &str = "tokenhub_auth";

#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenHubUser {
    pub id: String,
    pub email: String,
    #[serde(
        rename = "display_name",
        alias = "displayName",
        skip_serializing_if = "Option::is_none"
    )]
    pub display_name: Option<String>,
    #[serde(
        rename = "avatar_url",
        alias = "avatarUrl",
        skip_serializing_if = "Option::is_none"
    )]
    pub avatar_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenHubStoredAuth {
    pub token: String,
    pub user: TokenHubUser,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TokenHubEncryptedAuth {
    v: u8,
    nonce: String,
    data: String,
}

fn token_hub_key_material() -> Vec<u8> {
    let mut material = Vec::new();
    material.extend_from_slice(b"token-switch-tokenhub-auth-v1");
    material.extend_from_slice(crate::config::get_home_dir().to_string_lossy().as_bytes());
    if let Ok(user) = std::env::var("USER").or_else(|_| std::env::var("USERNAME")) {
        material.extend_from_slice(user.as_bytes());
    }
    material
}

fn token_hub_xor(data: &[u8], nonce: &[u8]) -> Vec<u8> {
    use sha2::{Digest, Sha256};

    let key_material = token_hub_key_material();
    let mut output = Vec::with_capacity(data.len());
    let mut counter: u64 = 0;

    while output.len() < data.len() {
        let mut hasher = Sha256::new();
        hasher.update(&key_material);
        hasher.update(nonce);
        hasher.update(counter.to_le_bytes());
        let block = hasher.finalize();

        for byte in block {
            if output.len() == data.len() {
                break;
            }
            output.push(data[output.len()] ^ byte);
        }
        counter = counter.saturating_add(1);
    }

    output
}

fn encrypt_token_hub_auth(auth: &TokenHubStoredAuth) -> Result<String, String> {
    use base64::Engine;

    let nonce_uuid = uuid::Uuid::new_v4();
    let nonce = nonce_uuid.as_bytes();
    let plain = serde_json::to_vec(auth).map_err(|e| e.to_string())?;
    let encrypted = token_hub_xor(&plain, nonce);
    let payload = TokenHubEncryptedAuth {
        v: 1,
        nonce: base64::engine::general_purpose::STANDARD.encode(nonce),
        data: base64::engine::general_purpose::STANDARD.encode(encrypted),
    };
    serde_json::to_string(&payload).map_err(|e| e.to_string())
}

fn decrypt_token_hub_auth(raw: &str) -> Result<TokenHubStoredAuth, String> {
    use base64::Engine;

    if let Ok(legacy) = serde_json::from_str::<TokenHubStoredAuth>(raw) {
        return Ok(legacy);
    }

    let payload: TokenHubEncryptedAuth = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    if payload.v != 1 {
        return Err("Unsupported TokenHub auth version".to_string());
    }
    let nonce = base64::engine::general_purpose::STANDARD
        .decode(payload.nonce)
        .map_err(|e| e.to_string())?;
    let encrypted = base64::engine::general_purpose::STANDARD
        .decode(payload.data)
        .map_err(|e| e.to_string())?;
    let plain = token_hub_xor(&encrypted, &nonce);
    serde_json::from_slice(&plain).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_token_hub_auth(
    state: tauri::State<'_, crate::store::AppState>,
) -> Result<Option<TokenHubStoredAuth>, String> {
    super::run_db_task(&state, |state| -> Result<_, crate::error::AppError> {
        let Some(raw) = state.db.get_setting(TOKEN_HUB_AUTH_SETTING_KEY)? else {
            return Ok(None);
        };

        match decrypt_token_hub_auth(&raw) {
            Ok(auth) => Ok(Some(auth)),
            Err(err) => {
                log::warn!("TokenHub auth decrypt failed, clearing stored auth: {err}");
                state.db.delete_setting(TOKEN_HUB_AUTH_SETTING_KEY)?;
                Ok(None)
            }
        }
    })
    .await
}

#[tauri::command]
pub async fn save_token_hub_auth(
    state: tauri::State<'_, crate::store::AppState>,
    auth: TokenHubStoredAuth,
) -> Result<bool, String> {
    super::run_db_task(&state, move |state| -> Result<_, String> {
        let encrypted = encrypt_token_hub_auth(&auth)?;
        state
            .db
            .set_setting(TOKEN_HUB_AUTH_SETTING_KEY, &encrypted)?;
        Ok(true)
    })
    .await
}

#[tauri::command]
pub async fn clear_token_hub_auth(
    state: tauri::State<'_, crate::store::AppState>,
) -> Result<bool, String> {
    super::run_db_task(&state, |state| -> Result<_, crate::error::AppError> {
        state.db.delete_setting(TOKEN_HUB_AUTH_SETTING_KEY)?;
        Ok(true)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokenhub_auth_keeps_legacy_user_fields() {
        let old = r#"{"token":"fake-token","user":{"id":"u","email":"u@example.test","displayName":"Old","avatarUrl":"https://example.test/a"}}"#;
        let auth = decrypt_token_hub_auth(old).unwrap();
        let stored = encrypt_token_hub_auth(&auth).unwrap();
        assert!(!stored.contains("fake-token"));

        let restored = decrypt_token_hub_auth(&stored).unwrap();
        let response = serde_json::to_value(restored).unwrap();
        assert_eq!(response["user"]["id"], "u");
        assert_eq!(response["user"]["display_name"], "Old");
        assert_eq!(response["user"]["avatar_url"], "https://example.test/a");
    }
}
