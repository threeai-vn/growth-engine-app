declare const qrcode: (type: number, level: "L" | "M" | "Q" | "H") => { addData(s: string): void; make(): void; createSvgTag(o: { cellSize: number; margin: number; scalable: boolean }): string };
export default qrcode;
