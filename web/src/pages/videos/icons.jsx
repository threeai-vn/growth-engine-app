// Icon của trang Video ngắn. ICO = icon nét mảnh trên nút; IC = icon giao diện app trên màn điện thoại giả.
const ico = d => () => <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
export const ICO = {
  fb: () => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1877f2" /><path fill="#fff" d="M13.4 19.5v-6.2h2.1l.4-2.6h-2.5V9.1c0-.8.3-1.3 1.4-1.3h1.2V5.5c-.4-.1-1.1-.2-1.9-.2-2.1 0-3.4 1.2-3.4 3.5v1.9H8.5v2.6h2.2v6.2z" /></svg>,
  yt: () => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#ff0033" /><path fill="#fff" d="M10 8.6v6.8l5.8-3.4z" /></svg>,
  safe: ico(`<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/><rect x="8" y="8" width="8" height="8" rx="1"/>`),
  eye: ico(`<path d="M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c5 0 8.5 4.4 9.5 7a12 12 0 0 1-2.6 3.8M6.5 6.6A12.300 12.300 0 0 0 2.500 12c1 2.600 4.500 7 9.500 7a9.500 9.500 0 0 0 4.300-1"/><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200"/>`),
  play: () => <svg className="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l13-7.500z" /></svg>,
  pause: () => <svg className="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.500h4.500v15H6zM13.500 4.500H18v15h-4.500z" /></svg>,
  back: ico(`<path d="M11 6 5 12l6 6M19 6l-6 6 6 6"/>`), fwd: ico(`<path d="m13 6 6 6-6 6M5 6l6 6-6 6"/>`),
  mute: ico(`<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>`),
  snd: ico(`<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.500 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13"/>`),
};
const sv = (d, f) => () => <svg viewBox="0 0 24 24" fill={f ? "currentColor" : "none"} stroke="currentColor" strokeWidth={f ? 0 : 1.9} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />;
export const IC = {
  search: sv('<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>'), dots: sv('<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>', 1),
  dotc: sv('<circle cx="12" cy="12" r="9.5"/><circle cx="7.5" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="16.5" cy="12" r=".8"/>'), back: sv('<path d="M15 4l-8 8 8 8"/>'),
  like: sv('<path d="M7 10v11H3V10h4zm0 0 4-8c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7.4a2 2 0 0 1-2 1.8H7"/>'), heart: sv('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>'),
  cmt: sv('<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.3-4.6A8.5 8.5 0 1 1 21 11.5z"/>'), share: sv('<path d="M14 5l7 7-7 7v-4c-5 0-8 1.5-10 5 0-6 3-11 10-11V5z"/>'),
  save: sv('<path d="M6 3h12v18l-6-4.5L6 21V3z"/>'), remix: sv('<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4M12 9v6M9 12h6"/>'),
  home: sv('<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3V11z"/>'), homef: sv('<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3V11z"/>', 1), reel: sv('<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M10 9.5v6l5-3-5-3z"/>'),
  user: sv('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5a6.5 6.5 0 0 1 11 0"/>'), bell: sv('<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4l2-2zM10 21.5h4"/>'), plus: sv('<circle cx="12" cy="12" r="9.5"/><path d="M12 8v8M8 12h8"/>'),
};
export const Kbd = ({ k }) => <kbd className="bk">{k}</kbd>;
