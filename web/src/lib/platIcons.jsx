// Biểu tượng 4 nền tảng đăng, dùng chung.
import { ICO } from "../pages/videos/icons.jsx";
const Ig = () => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#d62976" /><rect x="5.5" y="5.500" width="13" height="13" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.100" fill="none" stroke="#fff" strokeWidth="1.800" /><circle cx="16" cy="8" r="1.100" fill="#fff" /></svg>;
const Tt = () => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#fff" /><path d="M13.200 5h2.300c.2 1.700 1.200 2.800 2.800 3v2.300c-1 0-1.900-.3-2.800-.8v5a4.300 4.300 0 1 1-4.300-4.300l.6.050v2.400a1.950 1.950 0 1 0 1.400 1.900z" fill="#111" /></svg>;
export const PIC = { fb: ICO.fb, yt: ICO.yt, ig: Ig, tt: Tt };
export const PNAME = { fb: "Facebook", yt: "YouTube", ig: "Instagram", tt: "TikTok" };
