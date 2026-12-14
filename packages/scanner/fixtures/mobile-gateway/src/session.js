// Issues session tokens for the mobile app.
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

function issue(user, privateKey) {
  return jwt.sign({ sub: user.id }, privateKey, { algorithm: "RS256", expiresIn: "15m" });
}

function deviceId(serial) {
  return crypto.createHash("sha1").update(serial).digest("hex");
}

module.exports = { issue, deviceId };
