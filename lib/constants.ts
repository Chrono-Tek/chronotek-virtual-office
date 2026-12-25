export const APP_NAME = "Chronotek Virtual Office";
export const APP_VERSION = "0.1.0";

export const AUTH_ISSUER = "https://auth.mychronotek.com/";
export const AUTHORIZE_ENDPOINT = "https://auth.mychronotek.com/connect/authorize";
export const TOKEN_ENDPOINT = "https://auth.mychronotek.com/connect/token";
export const DEVICE_ENDPOINT = "https://auth.mychronotek.com/connect/device";
export const REVOCATION_ENDPOINT = "https://auth.mychronotek.com/connect/revoke";
export const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";
export const DEVICE_POLL_INTERVAL_SECONDS = 5;

export const MCP_RESOURCE = "https://admin.mychronotek.com/mcp";
export const MCP_ENDPOINT = "https://admin.mychronotek.com/mcp";

export const OAUTH_SCOPES = "agent.read offline_access";
export const DEFAULT_OAUTH_CLIENT_ID = "chronotek-grok";

export const PKCE_COOKIE = "cvo_pkce";
export const SESSION_COOKIE = "cvo_session";
export const SESSION_COOKIE_PREFIX = "cvo_session_";
export const SESSION_ID_PREFIX = "sid.";
export const SESSION_ID_BYTES = 32;
export const DEFAULT_SESSION_STORE_DIRNAME = "chronotek-virtual-office-sessions";

export const PKCE_MAX_AGE_SECONDS = 10 * 60;
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
