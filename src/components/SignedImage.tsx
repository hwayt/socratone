import type { ImgHTMLAttributes } from "react";
import { useSignedUrl } from "@/hooks/useSignedUrl";

/** An <img> for a stored image reference: private student work is shown through a signed URL. */
export const SignedImage = ({ src, ...props }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) => {
  const { signedUrl } = useSignedUrl(src);
  // Never put a raw "student-work/..." reference in src: it would 404 against the site
  return signedUrl && signedUrl !== src ? <img src={signedUrl} {...props} /> : src.startsWith("http") ? <img src={src} {...props} /> : null;
};
