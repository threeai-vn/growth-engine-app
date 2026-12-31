// Một trang lỗi thì chỉ trang đó báo lỗi, thanh bên vẫn dùng được (25/11/2026: tab Feed lỗi làm cả app tối thui).
import { Component } from "react";
export default class Boundary extends Component {
  state = { e: null };
  static getDerivedStateFromError(e) { return { e }; }
  render() {
    if (!this.state.e) return this.props.children;
    return <div className="empty" style={{ padding: 40 }}>
      <p>Trang này vừa gặp lỗi. Dữ liệu đã lưu không mất.</p>
      <p className="meta">{String(this.state.e && this.state.e.message || this.state.e)}</p>
      <button type="button" className="btn p" onClick={() => location.reload()}>Tải lại trang</button>
    </div>;
  }
}
