// Link dùng chung: đường dẫn /app/... đi trong app (không tải lại trang), còn lại là <a> thường (trang HTML cũ, link ngoài).
import { forwardRef } from "react";
import { Link } from "react-router-dom";

const Go = forwardRef(function Go({ to, children, ...rest }, ref) {
  if (typeof to === "string" && (to === "/app" || to.startsWith("/app/") || to.startsWith("/app?")))
    return <Link ref={ref} to={to.slice(4) || "/"} {...rest}>{children}</Link>;
  return <a ref={ref} href={to} {...rest}>{children}</a>;
});
export default Go;
