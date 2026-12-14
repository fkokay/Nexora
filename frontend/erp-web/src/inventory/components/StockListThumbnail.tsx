import { ImageIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "../../authApi";
import { STOCK_IMAGES_CHANGED, type StockImage } from "./StockCardImages";
import "./stock-list-thumbnail.css";

const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const imageType = /^(image\/jpeg|image\/png|image\/webp)$/i;

/** Only the primary uploaded image is shown; legacy free-text URLs aren't trusted here. */
export function StockListThumbnail({ itemId, token }: { itemId: string; token: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{ itemId: string; token: string; revision: number; url?: string }>();
  const base = guid.test(itemId) ? `/api/stock/items/${itemId}/images` : null;
  const result = loaded?.itemId === itemId && loaded.token === token && loaded.revision === revision ? loaded : undefined;
  const url = result?.url;

  useEffect(() => {
    const node = frame.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!base) return;
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === base) setRevision((current) => current + 1);
    };
    window.addEventListener(STOCK_IMAGES_CHANGED, changed);
    return () => window.removeEventListener(STOCK_IMAGES_CHANGED, changed);
  }, [base]);
  // Once loaded, keep the image while scrolling. Cancel offscreen in-flight reads.
  useEffect(() => {
    if (!base || !visible || !token || result) return;
    const controller = new AbortController();
    const settle = (url?: string) => { if (!controller.signal.aborted) setLoaded({ itemId, token, revision, url }); };
    const read = async () => {
      const metadata = await authenticatedFetch(base, token, { signal: controller.signal });
      if (!metadata.ok || controller.signal.aborted) return settle();
      const images: StockImage[] = await metadata.json();
      const main = Array.isArray(images) ? images.find((image) => image?.isMain === true && guid.test(image.id)) : undefined;
      if (!main || controller.signal.aborted) return settle();
      const content = await authenticatedFetch(`${base}/${main.id}/content`, token, { signal: controller.signal });
      if (!content.ok || controller.signal.aborted) return settle();
      const blob = await content.blob();
      if (!controller.signal.aborted && imageType.test(blob.type) && blob.size > 0) {
        settle(URL.createObjectURL(blob));
      } else settle();
    };
    void read().catch(() => settle());
    return () => controller.abort();
  }, [base, visible, itemId, token, revision, result]);
  useEffect(() => () => { if (loaded?.url) URL.revokeObjectURL(loaded.url); }, [loaded]);

  return <span ref={frame} className="stock-list-thumbnail" aria-hidden="true">
    {url ? <img src={url} alt="" decoding="async" onError={() => { if (result) setLoaded({ ...result, url: undefined }); }} /> : null}
    <ImageIcon size={13} strokeWidth={1.5} />
  </span>;
}
