/* Lig ilanı gösterimi: kart gerçekten görünür olduğunda sayılır (ücretli ilan raporu).
   Akıştaki kartlar (3. maçtan sonraki öne çıkan kart dahil) FlatList görünürlük ayarıyla izlenir; gorunurOran listede olmayan öğeler için kalır. */
export const LIG_GORUNUR_ORAN = 0.5;   // kartın en az yarısı
export const LIG_GORUNUR_MS = 1000;    // en az 1 saniye ekranda
export const LIG_GORUNURLUK = { itemVisiblePercentThreshold: LIG_GORUNUR_ORAN * 100, minimumViewTime: LIG_GORUNUR_MS };

/* Liste içeriğinde [y, y+h] aralığındaki öğenin, kaydırma konumu scrollY ve görünür yükseklik viewH
   iken görünen oranı (0..1). Ölçü yoksa 0. */
export function gorunurOran(y, h, scrollY, viewH) {
  if (!(h > 0) || !(viewH > 0)) return 0;
  const ust = Math.max(y, scrollY), alt = Math.min(y + h, scrollY + viewH);
  return Math.max(0, Math.min(1, (alt - ust) / h));
}

/* FlatList onViewableItemsChanged'den gelen öğelerden görünür lig kartlarını ayıklar */
export function gorunenLigler(viewableItems) {
  return (viewableItems || []).filter((v) => v && v.isViewable && v.item && v.item.kind === "lig" && v.item.lig).map((v) => v.item.lig);
}
