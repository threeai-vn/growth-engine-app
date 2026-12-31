// playwright-core đi kèm gói Python playwright trong .venv: khỏi cài thêm một bản node riêng.
const fs = require("fs"), path = require("path");
const lib = path.join(__dirname, "..", ".venv", "lib");
const py = fs.existsSync(lib) && fs.readdirSync(lib).map(d => path.join(lib, d, "site-packages/playwright/driver/package")).find(d => fs.existsSync(d));
if (!py) throw new Error("Chưa có Playwright trong .venv. Chạy lại file Cài Growth Engine.command");
module.exports = require(py);
