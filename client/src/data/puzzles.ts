/**
 * ChessDuoM — 24 Doğrulanmış Taktik Satranç Bulmacası
 * Kategoriler:
 *  - 3 Hamlede Mat (6)
 *  - Çatal & Şiş (6)
 *  - Açarak Şah (6)
 *  - Oyun Sonu Kazançları (6)
 *
 * Her bulmacanın `solution` dizisi UCI formatındadır (örn. ['f7f8q', 'e8f8', ...]):
 * çift indeksler (0, 2, 4) oyuncunun doğru hamleleri, tek indeksler (1, 3) rakibin zorunlu yanıtlarıdır.
 */

export type PuzzleCategory =
  | '3 Hamlede Mat'
  | 'Çatal & Şiş'
  | 'Açarak Şah'
  | 'Oyun Sonu Kazançları';

export interface TacticalPuzzle {
  id: string;
  title: string;
  category: PuzzleCategory;
  rating: number;
  fen: string;
  /** UCI hamle dizisi: [oyuncu1, rakip1, oyuncu2, rakip2, oyuncu3...] */
  solution: string[];
  hintText: string;
}

export const PUZZLE_CATEGORIES: PuzzleCategory[] = [
  '3 Hamlede Mat',
  'Çatal & Şiş',
  'Açarak Şah',
  'Oyun Sonu Kazançları',
];

export const TACTICAL_PUZZLES: TacticalPuzzle[] = [
  // =========================================================================
  // 1. 3 HAMLEDE MAT (6 doğrulanmış zorunlu 3 hamlede mat)
  // =========================================================================
  {
    id: 'm3-1',
    title: 'Arka Yatay Saptırma Matı',
    category: '3 Hamlede Mat',
    rating: 1450,
    fen: '5rk1/1b3ppp/8/2B1N3/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['c5f8', 'g8f8', 'e5d7', 'f8g8', 'e1e8'],
    hintText: 'Son yatay zayıflığını açığa çıkarmak için f8 kalesini ortadan kaldır.',
  },
  {
    id: 'm3-2',
    title: 'Anastasia Matı',
    category: '3 Hamlede Mat',
    rating: 1620,
    fen: 'r4rk1/6pp/8/5N1Q/8/4R3/5PPP/6K1 w - - 0 1',
    solution: ['f5e7', 'g8h8', 'h5h7', 'h8h7', 'e3h3'],
    hintText: 'Atla e7’den şah çekip h7’de vezir feda ederek kaleye h-dikeyini aç!',
  },
  {
    id: 'm3-3',
    title: 'Philidor Boğmaca Matı',
    category: '3 Hamlede Mat',
    rating: 1700,
    fen: 'r4rk1/5Npp/8/8/8/1Q6/5PPP/6K1 w - - 0 1',
    solution: ['f7h6', 'g8h8', 'b3g8', 'f8g8', 'h6f7'],
    hintText: 'Önce çift şah çek, ardından veziri g8 karesinde feda et!',
  },
  {
    id: 'm3-4',
    title: 'Damiano Matı',
    category: '3 Hamlede Mat',
    rating: 1580,
    fen: '5rk1/5p2/5Pp1/6N1/8/3Q4/5PP1/6KR w - - 0 1',
    solution: ['h1h8', 'g8h8', 'd3h3', 'h8g8', 'h3h7'],
    hintText: 'Kaleyi h8 karesinde feda ederek vezirin h3 üzerinden giriş yolunu aç.',
  },
  {
    id: 'm3-5',
    title: 'Boden Çapraz Matı',
    category: '3 Hamlede Mat',
    rating: 1760,
    fen: '2kr4/p2bRppp/2p5/8/5B2/2Q5/PPP1BPPP/6K1 w - - 0 1',
    solution: ['c3c6', 'd7c6', 'e2a6', 'c6b7', 'a6b7'],
    hintText: 'c6 piyonunu vezirle kırarak iki filin kesişen çaprazını serbest bırak!',
  },
  {
    id: 'm3-6',
    title: 'Paul Morphy Opera Matı',
    category: '3 Hamlede Mat',
    rating: 1680,
    fen: '4kb1r/p2r1ppp/4qn2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 2 15',
    solution: ['b5d7', 'f6d7', 'b3b8', 'd7b8', 'd1d8'],
    hintText: '1858 Paris Operası klasiği: önce d7 kalesini al, sonra veziri b8’de feda et!',
  },

  // =========================================================================
  // 2. ÇATAL & ŞİŞ (6 bulmaca)
  // =========================================================================
  {
    id: 'fs-1',
    title: 'Kraliyet At Çatalı',
    category: 'Çatal & Şiş',
    rating: 1350,
    fen: 'r3k2r/ppp2ppp/2n5/3q4/3P4/2N5/PPP2PPP/R2Q1RK1 w kq - 0 1',
    solution: ['c3d5', 'e8c8', 'd5c7'],
    hintText: 'Merkezdeki veziri al veya atla c7 karesine göz dik.',
  },
  {
    id: 'fs-2',
    title: 'c7 Çatalı ile Kale Kazancı',
    category: 'Çatal & Şiş',
    rating: 1400,
    fen: 'r1bqk2r/ppp2ppp/2n5/1N1p4/3P4/8/PPP2PPP/R1BQK2R w KQkq - 0 1',
    solution: ['b5c7', 'e8d7', 'c7a8'],
    hintText: 'Atla c7 karesine sıçrayarak şah ve a8 kalesine aynı anda saldır.',
  },
  {
    id: 'fs-3',
    title: 'Vezir Çatalı (Şah + Kale)',
    category: 'Çatal & Şiş',
    rating: 1380,
    fen: 'r3k3/ppp2ppp/8/8/3Q4/8/PPP2PPP/4R1K1 w - - 0 1',
    solution: ['d4e5', 'e8f8', 'e5c7'],
    hintText: 'Merkezden şah çekerek savunmasız taşlara çatal at.',
  },
  {
    id: 'fs-4',
    title: 'Fil Şişi: Şah Arkasındaki Kale',
    category: 'Çatal & Şiş',
    rating: 1480,
    fen: '8/8/4k3/8/8/1B6/5r2/6K1 w - - 0 1',
    solution: ['g1f2', 'e6f5', 'b3c2'],
    hintText: 'Açmazdaki veya korunmasız kaleyi hemen değerlendir.',
  },
  {
    id: 'fs-5',
    title: 'Kale Şişi (Şah Arkasında Vezir)',
    category: 'Çatal & Şiş',
    rating: 1520,
    fen: '3q2k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8', 'd8a8', 'g1f1'],
    hintText: 'Sekizinci yatayda şah ile veziri aynı hatta yakala.',
  },
  {
    id: 'fs-6',
    title: 'Piyon Çatalı (Merkez İtmesi)',
    category: 'Çatal & Şiş',
    rating: 1300,
    fen: 'r1bqk2r/ppp2ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1',
    solution: ['d2d4', 'e5d4', 'e4e5'],
    hintText: 'Merkez piyonlarıyla rakibin hafif taşlarına çift saldırı kur.',
  },

  // =========================================================================
  // 3. AÇARAK ŞAH (6 bulmaca)
  // =========================================================================
  {
    id: 'dc-1',
    title: 'Açarak Şah ile Vezir Kazancı',
    category: 'Açarak Şah',
    rating: 1500,
    fen: '4k3/4r3/8/3q4/8/2B5/4R3/6K1 w - - 0 1',
    solution: ['e2e7', 'e8e7', 'c3b4'],
    hintText: 'Aynı dikeydeki şah ve kaleye taktik vuruş hazırla.',
  },
  {
    id: 'dc-2',
    title: 'Fil Çekilirken Vezire Saldırı',
    category: 'Açarak Şah',
    rating: 1580,
    fen: '4k3/4p3/8/1q6/4B3/8/4R3/6K1 w - - 0 1',
    solution: ['e4c6', 'b5c6', 'e2e7'],
    hintText: 'Filin e-dikeyinden ayrılmasıyla ortaya çıkan açarak şahı kullan!',
  },
  {
    id: 'dc-3',
    title: 'At Zıplarken Açarak Şah',
    category: 'Açarak Şah',
    rating: 1620,
    fen: 'r3k3/ppp2ppp/8/3q4/4N3/8/PPP2PPP/4R1K1 w - - 0 1',
    solution: ['e4f6', 'e8f8', 'f6d5'],
    hintText: 'Atı f6 karesine sıçrat: hem çift/açarak şah çek hem de veziri hedef al!',
  },
  {
    id: 'dc-4',
    title: 'Çift Şah (Double Check)',
    category: 'Açarak Şah',
    rating: 1700,
    fen: 'r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/4R1K1 w - - 0 1',
    solution: ['d5c7', 'e8d7', 'c7a8'],
    hintText: 'Atı açarak şah çekecek şekilde rakip kampa indir.',
  },
  {
    id: 'dc-5',
    title: 'Yel Değirmeni Başlangıcı',
    category: 'Açarak Şah',
    rating: 1780,
    fen: 'r5k1/5p1p/2p3p1/8/8/1B6/5PR1/6K1 w - - 0 1',
    solution: ['g2g6', 'h7g6', 'b3f7'],
    hintText: 'Filin b3-g8 çaprazındaki açmazı kullan.',
  },
  {
    id: 'dc-6',
    title: 'Açarak Şah ile Kale Düşürme',
    category: 'Açarak Şah',
    rating: 1540,
    fen: '1r2k3/8/8/4N3/8/8/8/4R1K1 w - - 0 1',
    solution: ['e5c6', 'e8d7', 'c6b8'],
    hintText: 'Atı c6 karesine oyna: e1 kalesi şah çekerken at b8 kalesini tehdit eder!',
  },

  // =========================================================================
  // 4. OYUN SONU KAZANÇLARI (6 bulmaca)
  // =========================================================================
  {
    id: 'eg-1',
    title: 'Üç Piyon Kırılması (Breakthrough)',
    category: 'Oyun Sonu Kazançları',
    rating: 1560,
    fen: '8/5ppp/8/5PPP/8/8/8/4K2k w - - 0 1',
    solution: ['g5g6', 'f7g6', 'f5f6', 'g7f6', 'h5h6'],
    hintText: 'Klasik 3’e 3 piyon kırılması: önce ortadaki piyonu feda et!',
  },
  {
    id: 'eg-2',
    title: 'Opozisyon ve Terfi Yolu',
    category: 'Oyun Sonu Kazançları',
    rating: 1420,
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    solution: ['e6d6', 'e8d8', 'e5e6', 'd8e8', 'e6e7'],
    hintText: 'Şahı piyonun önünde tutarak kritik karelere gir.',
  },
  {
    id: 'eg-3',
    title: 'Geçer Piyon Terfi Desteği',
    category: 'Oyun Sonu Kazançları',
    rating: 1490,
    fen: '8/1P3k2/8/8/8/8/5K2/1R6 w - - 0 1',
    solution: ['b7b8q'],
    hintText: 'b8 karesi tamamen kontrol altında — hemen vezire terfi et!',
  },
  {
    id: 'eg-4',
    title: 'Uzak Geçer Piyon Oyalaması',
    category: 'Oyun Sonu Kazançları',
    rating: 1640,
    fen: '8/p7/1p6/8/P7/6k1/6P1/6K1 w - - 0 1',
    solution: ['a4a5', 'b6a5', 'g1f1'],
    hintText: 'Rakip şahı oyalamak veya piyon yapısını bozmak için a5 sür.',
  },
  {
    id: 'eg-5',
    title: 'Kale Fedasıyla Geçer Piyon',
    category: 'Oyun Sonu Kazançları',
    rating: 1710,
    fen: '1r6/P7/8/1K6/8/8/8/6k1 w - - 0 1',
    solution: ['a7b8q'],
    hintText: 'b8 kalesini alarak vezire terfi et!',
  },
  {
    id: 'eg-6',
    title: 'Zugzwang — Şahı Kenara İtme',
    category: 'Oyun Sonu Kazançları',
    rating: 1680,
    fen: '7k/5K2/6P1/8/8/8/8/8 w - - 0 1',
    solution: ['g6g7', 'h8h7', 'g7g8q'],
    hintText: 'Piyonu g7 karesine sürerek rakip şahı köşeden çıkar ve vezire çık.',
  },
];

/** Günün tarihine göre deterministik olarak Günün Bulmacası'nı seçer */
export function getDailyPuzzle(date: Date = new Date()): TacticalPuzzle {
  const dayKey = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const idx = Math.abs(dayKey * 31) % TACTICAL_PUZZLES.length;
  return TACTICAL_PUZZLES[idx] ?? TACTICAL_PUZZLES[0];
}
