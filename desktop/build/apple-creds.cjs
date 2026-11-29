// Fills the notarization credentials from this machine when they aren't
// already in the environment: the App Store Connect API key the phone app uses
// (mobile/AuthKey_<id>.p8, git-ignored) plus its key id and issuer id from
// mobile/eas.json. Nothing is printed or written; env values always win.
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

function loadAppleCreds(env = process.env) {
  if (env.APPLE_API_KEY && env.APPLE_API_KEY_ID && env.APPLE_API_ISSUER) return "env";
  if (env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID) return "env";
  const mobile = join(__dirname, "..", "..", "mobile");
  try {
    const ios = JSON.parse(readFileSync(join(mobile, "eas.json"), "utf8"))?.submit?.production?.ios ?? {};
    const keyPath = join(mobile, `AuthKey_${ios.ascApiKeyId}.p8`);
    if (ios.ascApiKeyId && ios.ascApiKeyIssuerId && existsSync(keyPath)) {
      env.APPLE_API_KEY = keyPath;
      env.APPLE_API_KEY_ID = ios.ascApiKeyId;
      env.APPLE_API_ISSUER = ios.ascApiKeyIssuerId;
      return "mobile/eas.json";
    }
  } catch {}
  return null;
}

module.exports = { loadAppleCreds };
