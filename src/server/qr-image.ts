import QRCode from "qrcode";
import { appUrl } from "./app-url";

// What a printed code encodes: the permanent short link, never the menu URL itself.
export const qrTarget = (code: string) => appUrl(`/q/${code}`);

const options = (color: string) => ({ errorCorrectionLevel: "M" as const, margin: 2, color: { dark: color, light: "#ffffff" } });

export const qrSvg = (code: string, color: string) => QRCode.toString(qrTarget(code), { ...options(color), type: "svg" });

export const qrPng = (code: string, color: string) => QRCode.toBuffer(qrTarget(code), { ...options(color), type: "png", width: 1024 });
