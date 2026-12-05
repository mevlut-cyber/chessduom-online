import type { PlayerColor } from '../types/chess';

/**
 * ChessDuoM — Özel Açılış Pratiği Repertuvarı (/openings)
 * Özellikle 1.d4 sistemleri (Vezir Gambiti, Londra Sistemi, Katalan, Anti-Grünfeld 3.h4)
 * ile Sicilya ve Berlin Savunması ana hatlarını içerir.
 */

export interface OpeningStep {
  /** UCI hamlesi (örn. 'd2d4') */
  uci: string;
  /** Standart cebirsel notasyon (örn. 'd4') */
  san: string;
  /** Hamlenin stratejik açıklaması (Türkçe) */
  explanation: string;
}

export interface OpeningLine {
  id: string;
  name: string;
  eco: string;
  group: '1.d4 Sistemleri' | '1.e4 Savunmaları';
  playerColor: PlayerColor;
  badge: string;
  summary: string;
  steps: OpeningStep[];
}

export const OPENING_LINES: OpeningLine[] = [
  {
    id: 'qgd-main',
    name: 'Vezir Gambiti (Kabul Edilmemiş)',
    eco: 'D37',
    group: '1.d4 Sistemleri',
    playerColor: 'w',
    badge: '1.d4 d5 2.c4',
    summary:
      'Merkezde d5 karesine baskı kurarak alan üstünlüğü ve aktif taş gelişimi sağlayan klasik 1.d4 ana sistemi.',
    steps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Merkezi kontrol et ve c1 filinin yolunu aç.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Siyah merkezde simetrik karşılık veriyor.' },
      { uci: 'c2c4', san: 'c4', explanation: 'Vezir Gambiti! Siyahın d5 merkez piyonuna yandan baskı kur.' },
      { uci: 'e7e6', san: 'e6', explanation: 'Siyah d5 piyonunu e6 ile sağlamca destekliyor.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'd5 karesine basıncı artır ve e4 sürüşünü hazırla.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Siyah şah kanadı atını geliştirerek merkezi koruyor.' },
      { uci: 'c1g5', san: 'Bg5', explanation: 'f6 atını açmaza alarak d5 üzerindeki savunmayı zayıflat.' },
      { uci: 'f8e7', san: 'Be7', explanation: 'Siyah açmazı kırıp kısa rok hazırlıyor.' },
      { uci: 'e2e3', san: 'e3', explanation: 'f1 filinin çaprazını aç ve sağlam bir merkez zinciri kur.' },
      { uci: 'e8g8', san: 'O-O', explanation: 'Siyah şahını güvene aldı.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Atı doğal karesine geliştir; e5 kontrolü ve rok hazır.' },
    ],
  },
  {
    id: 'london-system',
    name: 'Londra Sistemi',
    eco: 'D02',
    group: '1.d4 Sistemleri',
    playerColor: 'w',
    badge: '1.d4 d5 2.Bf4',
    summary:
      'Sarsılmaz c3-d4-e3 piyon piramidi ve aktif c1-h6 filiyle her seviyede güvenilir ve stratejik 1.d4 kurulumu.',
    steps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Merkeze sağlam bir başlangıç yap.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Siyah d5 ile merkezi paylaşıyor.' },
      { uci: 'c1f4', san: 'Bf4', explanation: 'Londra’nın imzası! e3 sürmeden önce koyu renkli fili dışarı çıkar.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Siyah atını geliştiriyor.' },
      { uci: 'e2e3', san: 'e3', explanation: 'Sağlam piyon yapısını kur ve f1 filinin yolunu aç.' },
      { uci: 'c7c5', san: 'c5', explanation: 'Siyah d4 merkezine c5 ile saldırıyor.' },
      { uci: 'c2c3', san: 'c3', explanation: 'Londra piramidini tamamla: d4 piyonu artık kaya gibi sağlam.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'Siyah vezir kanadı atını oyuna sokuyor.' },
      { uci: 'b1d2', san: 'Nd2', explanation: 'c3 karesini kapatmadan atı geliştir ve e4/f3 esnekliği kazan.' },
      { uci: 'e7e6', san: 'e6', explanation: 'Siyah koyu renkli filini açıyor.' },
      { uci: 'g1f3', san: 'Ngf3', explanation: 'e5 karesine hakim ol ve kısa rok hazırlığını bitir.' },
      { uci: 'f8d6', san: 'Bd6', explanation: 'Siyah f4 filini değişmek istiyor.' },
      { uci: 'f4g3', san: 'Bg3', explanation: 'Fili g3’e çek: Bxg3 sonrası hxg3 ile h-dikeyini kaleden yararlanmak için aç!' },
    ],
  },
  {
    id: 'catalan-opening',
    name: 'Katalan Açılışı',
    eco: 'E04',
    group: '1.d4 Sistemleri',
    playerColor: 'w',
    badge: '1.d4 Nf6 2.c4 e6 3.g3',
    summary:
      'Bg2 fianchetto filiyle uzun a8-h1 çaprazında ezici uzun vadeli baskı kuran büyükusta favorisi.',
    steps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Klasik d4 açılışıyla merkezde alan kazan.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Siyah e4’ü engelleyerek esnek gelişiyor.' },
      { uci: 'c2c4', san: 'c4', explanation: 'Merkez hakimiyetini genişlet.' },
      { uci: 'e7e6', san: 'e6', explanation: 'Siyah d5 veya Bb4+ hazırlıyor.' },
      { uci: 'g2g3', san: 'g3', explanation: 'Katalan kurulumu! Filin g2 karesinden tüm uzun çapraza hükmedecek.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Siyah merkezi d5 ile destekliyor.' },
      { uci: 'f1g2', san: 'Bg2', explanation: 'Katalan filini yerleştir; b7 ve d5 sürekli baskı altında.' },
      { uci: 'f8e7', san: 'Be7', explanation: 'Siyah gelişime devam edip rok hazırlıyor.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Merkezi güçlendir ve kısa rok aç.' },
      { uci: 'e8g8', san: 'O-O', explanation: 'Siyah rok yaptı.' },
      { uci: 'e1g1', san: 'O-O', explanation: 'Şahı güvene al, artık c4-d5 gerilimini rahatça yönetebilirsin.' },
      { uci: 'd5c4', san: 'dxc4', explanation: 'Siyah Açık Katalan’a girerek c4 piyonunu aldı.' },
      { uci: 'd1c2', san: 'Qc2', explanation: 'c4 piyonunu geri isterken e4 sürüşünü de destekle!' },
    ],
  },
  {
    id: 'anti-grunfeld-h4',
    name: 'Anti-Grünfeld 3.h4 Hattı',
    eco: 'D80',
    group: '1.d4 Sistemleri',
    playerColor: 'w',
    badge: '1.d4 Nf6 2.c4 g6 3.h4!',
    summary:
      'Grünfeld ve Şah-Hint kurulumlarına karşı şah kanadından h4-h5 saldırısıyla anında inisiyatif alan keskin modern silah.',
    steps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Merkezi d4 ile ele geçir.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Siyah hipermodern savunmaya hazırlanıyor.' },
      { uci: 'c2c4', san: 'c4', explanation: 'Geniş merkez kurulumuna devam et.' },
      { uci: 'g7g6', san: 'g6', explanation: 'Siyah Bg7 fianchetto hazırlığı yapıyor.' },
      { uci: 'h2h4', san: 'h4', explanation: 'ChessDuoM özel silahı 3.h4! Siyahın g6 yapısına doğrudan h5 tehdidiyle saldır.' },
      { uci: 'f8g7', san: 'Bg7', explanation: 'Siyah planına sadık kalarak filini geliştiriyor.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'e4 karesini hazırlayarak güçlü merkez kur.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Siyah Grünfeld karşı vuruşuyla merkezi kırıyor.' },
      { uci: 'c4d5', san: 'cxd5', explanation: 'Merkezdeki gerilimi çözüp e4 sürüşüyle tempo kazan.' },
      { uci: 'f6d5', san: 'Nxd5', explanation: 'Siyah atıyla geri alıyor.' },
      { uci: 'e2e4', san: 'e4', explanation: 'Dev merkez kur ve d5 atını tempo ile kov!' },
      { uci: 'd5c3', san: 'Nxc3', explanation: 'Siyah c3 atını kırıyor.' },
      { uci: 'b2c3', san: 'bxc3', explanation: 'd4 piyonunu güçlendir ve açık b-dikeyini kazan.' },
      { uci: 'c7c5', san: 'c5', explanation: 'Siyah d4’e baskı yapıyor.' },
      { uci: 'h4h5', san: 'h5', explanation: 'Şah kanadında g6 piyonunu parçala ve h-dikeyini aç!' },
    ],
  },
  {
    id: 'sicilian-najdorf',
    name: 'Sicilya Savunması — Najdorf',
    eco: 'B90',
    group: '1.e4 Savunmaları',
    playerColor: 'b',
    badge: '1.e4 c5 ... 5...a6',
    summary:
      '1.e4’e karşı en dinamik ve iddialı karşı saldırı repertuvarı: asimetrik yapı, b5 alan kazancı ve merkez mücadelesi.',
    steps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Beyaz şah piyonuyla başlıyor.' },
      { uci: 'c7c5', san: 'c5', explanation: 'Sicilya Savunması! d4 karesini yandan kontrol ederek asimetrik oyun kur.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Beyaz d4 sürüşünü hazırlıyor.' },
      { uci: 'd7d6', san: 'd6', explanation: 'e5 karesini tut ve Nf6 gelişimini hazırla.' },
      { uci: 'd2d4', san: 'd4', explanation: 'Beyaz Açık Sicilya’ya giriyor.' },
      { uci: 'c5d4', san: 'cxd4', explanation: 'Yan piyonla merkez piyonunu değişerek yarı açık c-dikeyini kazan.' },
      { uci: 'f3d4', san: 'Nxd4', explanation: 'Beyaz atla d4’ü geri alıyor.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'e4 piyonuna saldırarak Beyazı Nc3 oynamaya zorla.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'Beyaz e4 piyonunu koruyor.' },
      { uci: 'a7a6', san: 'a6', explanation: 'Najdorf’un kilit hamlesi! b5 karesini kontrol et ve e5 sürüşünü hazırla.' },
      { uci: 'c1e3', san: 'Be3', explanation: 'Beyaz İngiliz Saldırısı’na hazırlanıyor.' },
      { uci: 'e7e5', san: 'e5', explanation: 'Merkezde alan kazan ve d4 atını hemen kov!' },
      { uci: 'd4b3', san: 'Nb3', explanation: 'At b3 karesine çekiliyor.' },
      { uci: 'c8e6', san: 'Be6', explanation: 'd5 karesini kontrol et ve hızlı vezir kanadı gelişimine devam et.' },
    ],
  },
  {
    id: 'berlin-defense',
    name: 'Berlin Savunması (İspanyol)',
    eco: 'C67',
    group: '1.e4 Savunmaları',
    playerColor: 'b',
    badge: '1.e4 e5 2.Nf3 Nc6 3.Bb5 Nf6',
    summary:
      'Dünya Şampiyonluğu maçlarının geçilmez duvarı! Vezirlerin erken değişildiği, fil çiftine dayalı sağlam oyun sonu sistemi.',
    steps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Beyaz merkezden başlıyor.' },
      { uci: 'e7e5', san: 'e5', explanation: 'Klasik açık oyun cevabı.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Beyaz e5 piyonuna saldırıyor.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'e5 piyonunu doğal gelişimle koru.' },
      { uci: 'f1b5', san: 'Bb5', explanation: 'Beyaz İspanyol Açılışı (Ruy Lopez) oynuyor.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Berlin Savunması! Pasif savunma yerine doğrudan e4 piyonuna karşı saldır.' },
      { uci: 'e1g1', san: 'O-O', explanation: 'Beyaz e4 piyonunu taktiksel olarak bırakıp rok atıyor.' },
      { uci: 'f6e4', san: 'Nxe4', explanation: 'e4 piyonunu cesurca al — merkez açılıyor.' },
      { uci: 'd2d4', san: 'd4', explanation: 'Beyaz d-dikeyini ve e-dikeyini açıyor.' },
      { uci: 'e4d6', san: 'Nd6', explanation: 'Atı d6’ya çekerek hem b5 filine saldır hem e-dikeyinden çık!' },
      { uci: 'b5c6', san: 'Bxc6', explanation: 'Beyaz c6 atını kırıyor.' },
      { uci: 'd7c6', san: 'dxc6', explanation: 'd-piyonuyla al: hem c8 filin açılsın hem de vezir değişimi hazırlansın.' },
      { uci: 'd4e5', san: 'dxe5', explanation: 'Beyaz e5’i alıp d6 atına saldırıyor.' },
      { uci: 'd6f5', san: 'Nf5', explanation: 'Atı aktif f5 karesine yerleştir; Berlin Duvarı kuruluyor!' },
      { uci: 'd1d8', san: 'Qxd8+', explanation: 'Beyaz vezirleri değişerek Siyahın rok hakkını alıyor.' },
      { uci: 'e8d8', san: 'Kxd8', explanation: 'Şah merkezde güvende, fil çiftinle kaya gibi sağlam Berlin oyun sonuna geçtin!' },
    ],
  },
];
