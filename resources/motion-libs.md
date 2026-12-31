# Bộ thư viện motion design (20 repo GitHub)

Lưu ngày 15/11/2026 từ một bài Facebook ("Fable 5.2 + 20 GitHub repos…"). Dùng làm danh mục tra cứu khi dựng reel, video dài, thumbnail động hoặc trang demo bằng code.
Cả 20 link đã được kiểm là mở được (15/11/2026). Chưa tải repo nào về máy: cần cái nào thì cài cái đó.

Bài gốc còn nói mỗi repo có demo trực tiếp với preset Soft / Snappy / Chaos. Đó là trang demo riêng của người đăng, không nằm trong các repo này.

## Dựng video từ code (gần nhất với cách Growth Engine đang làm)

| Thư viện | Dùng để | Link |
|---|---|---|
| Remotion | Dựng video bằng React, render ra MP4 | https://github.com/remotion-dev/remotion |
| Motion Canvas | Explainer hoạt hình viết bằng code (TypeScript), có trình xem trước | https://github.com/motion-canvas/motion-canvas |
| HyperFrames | Render HTML thành video | https://github.com/heygen-com/hyperframes |
| Theatre.js | Trình sửa keyframe trực quan ngay trong trình duyệt | https://github.com/theatre-js/theatre |

## Chuyển động và timeline

| Thư viện | Dùng để | Link |
|---|---|---|
| GSAP | Timeline, stagger, animation theo cuộn trang | https://github.com/greensock/GSAP |
| Motion | Animation kiểu lò xo và cử chỉ | https://github.com/motiondivision/motion |
| anime.js | Tween nhẹ cho CSS, SVG, DOM | https://github.com/juliangarnier/anime |
| react-spring | Animation giao diện theo vật lý (React) | https://github.com/pmndrs/react-spring |
| mo.js | Hiệu ứng bùng nổ, hình khối motion graphics | https://github.com/mojs/mojs |

## Phát lại animation làm sẵn

| Thư viện | Dùng để | Link |
|---|---|---|
| lottie-web | Chạy animation After Effects trên web | https://github.com/airbnb/lottie-web |
| Rive | Animation tương tác theo máy trạng thái | https://github.com/rive-app/rive-wasm |

## Vẽ 2D, 3D, vật lý, hạt

| Thư viện | Dùng để | Link |
|---|---|---|
| three.js | Cảnh 3D trong trình duyệt | https://github.com/mrdoob/three.js |
| PixiJS | Vẽ 2D nhanh bằng WebGL | https://github.com/pixijs/pixijs |
| p5.js | Creative coding, hình sinh ngẫu nhiên | https://github.com/processing/p5.js |
| Paper.js | Vẽ và xử lý hình vector bằng code | https://github.com/paperjs/paper.js |
| matter.js | Vật lý 2D (rơi, va chạm) | https://github.com/liabru/matter-js |
| tsParticles | Hiệu ứng hạt | https://github.com/tsparticles/tsparticles |

## Chữ, nét vẽ, cuộn trang

| Thư viện | Dùng để | Link |
|---|---|---|
| Vivus | Animation vẽ nét SVG | https://github.com/maxwellito/vivus |
| Typed.js | Hiệu ứng gõ chữ | https://github.com/mattboldt/typed.js |
| Lenis | Cuộn trang mượt | https://github.com/darkroomengineering/lenis |

## Gợi ý dùng cho các dự án ở đây

- Reel vẽ bằng code: GSAP hoặc anime.js cho timeline; Vivus cho nét vẽ tay; Typed.js cho chữ gõ; matter.js khi cần vật rơi, va chạm; tsParticles hoặc mo.js cho điểm nhấn.
- Video dài AI Niche: Remotion hoặc Motion Canvas cho đoạn minh hoạ; three.js cho cảnh 3D.
- Trang web, landing: Motion, react-spring, Lenis.

## Trước khi dùng cho video đăng kênh

Đọc file LICENSE của từng repo. Một số thư viện có điều khoản riêng cho việc dùng thương mại (đáng kiểm nhất: Remotion, GSAP, Rive). Phần giấy phép này chưa được kiểm ở đây.
