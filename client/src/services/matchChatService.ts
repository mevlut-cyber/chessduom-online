import type { DifficultyLevel, GameResult, MoveRecord, PlayerColor } from '../types/chess';

/**
 * ChessDuoM — Maç İçi Sohbet Servisi (Faz 1: Yerel + Bot Tepkileri)
 * Faz 2'de aynı mesaj veri modeli doğrudan Socket.io oda olaylarına (chat:message) bağlanacaktır.
 */

export interface MatchChatMessage {
  id: string;
  sender: string;
  role: 'self' | 'opponent' | 'system';
  text: string;
  timestamp: string;
}

export function formatChatTime(date = new Date()): string {
  return date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function createChatMessage(
  sender: string,
  role: MatchChatMessage['role'],
  text: string
): MatchChatMessage {
  return {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sender,
    role,
    text,
    timestamp: formatChatTime(),
  };
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Maç açılışında botun selamlama mesajı */
export function getBotOpeningMessage(difficulty: DifficultyLevel): string {
  const byLevel: Record<DifficultyLevel, string[]> = {
    1: [
      'Selam! Keyifli ve rahat bir oyun olsun, başarılar.',
      'Hoş geldin! Güzel hamleler görelim, iyi oyunlar.',
    ],
    2: [
      'İyi oyunlar! Merkez kontrolü için hazırım.',
      'Selam! Temiz ve tempolu bir maç olsun, başarılar.',
    ],
    3: [
      'İyi oyunlar! Taktiklere dikkat et, sağlam bir maç olacak.',
      'Başarılar! Güzel bir mücadele bizi bekliyor.',
    ],
    4: [
      'İyi oyunlar! Tam odakla masadayım, hamleni bekliyorum.',
      'Başarılar! En keskin varyantlarla karşılaşmaya hazırım.',
    ],
  };
  return pickRandom(byLevel[difficulty]);
}

/**
 * Bot veya oyuncu hamlesi sonrasında doğal ve seyrek Türkçe satranç tepkisi üretir.
 * Her hamlede konuşmaması için yalnızca anlamlı anlarda (şah, taş alma, terfi, açılış) tetiklenir.
 */
export function getBotMoveReaction(
  move: MoveRecord,
  botColor: PlayerColor
): string | null {
  const isBotMove = move.color === botColor;

  if (move.isCheckmate) return null; // Maç sonu mesajı ayrı verilir

  if (isBotMove) {
    if (move.isCheck) {
      return pickRandom([
        'Şah! Savunmanı merak ediyorum.',
        'Şah! Şahını güvende tutmalısın.',
        'Şah! Baskı artıyor.',
      ]);
    }
    if (move.promotion) {
      return pickRandom([
        'Piyon terfi etti, tahtada işler ciddileşiyor!',
        'Yeni vezir oyunda, bakalım nasıl karşılayacaksın.',
      ]);
    }
    if (move.captured) {
      const highValue = move.captured === 'q' || move.captured === 'r';
      if (highValue || Math.random() < 0.45) {
        return pickRandom([
          'Bu taşı bırakmamalıydın, teşekkürler!',
          'Güzel bir taş kazancı yakaladım.',
          'Materyal dengesi biraz değişti gibi.',
          'Taş değişimleri oyunu açıyor.',
        ]);
      }
    }
    if (move.san === 'O-O' || move.san === 'O-O-O') {
      if (Math.random() < 0.6) {
        return pickRandom([
          'Şahı güvene aldım, şimdi orta oyun başlasın.',
          'Rok tamamlandı, taşlarımı oyuna sokuyorum.',
        ]);
      }
    }
    return null;
  }

  // Oyuncunun hamlesine tepki
  if (move.isCheck) {
    return pickRandom([
      'Keskin bir şah! Hemen çözüm bulmalıyım.',
      'Güzel şah, dikkatli savunmam gerekiyor.',
    ]);
  }
  if (move.captured === 'q') {
    return pickRandom([
      'Vezirimi kaptırdım! İşim epey zorlaştı.',
      'Eyvah, vezir gitti ama mücadeleyi bırakmıyorum.',
    ]);
  }
  if ((move.captured === 'r' || move.captured === 'b' || move.captured === 'n') && Math.random() < 0.35) {
    return pickRandom([
      'İyi gördün, sağlam bir alış!',
      'Güzel hamle, pozisyonu yeniden kurmalıyım.',
    ]);
  }

  return null;
}

/** Maç bittiğinde botun sportmen kapanış tepkisi */
export function getBotGameEndMessage(
  result: GameResult,
  botColor: PlayerColor
): string {
  if (result.winner === 'draw') {
    return pickRandom([
      'Çok dengeli bir mücadeleydi, tebrikler! Bir rövanş daha atalım mı?',
      'Temiz bir beraberlik oldu, eline sağlık!',
    ]);
  }

  if (result.winner === botColor) {
    return pickRandom([
      'Güzel maçtı! Hemen bir rövanş alıp skoru eşitleyebilirsin.',
      'Keyifli oyundu, bir sonraki maçta daha da zorlayacağına eminim!',
    ]);
  }

  return pickRandom([
    'Tebrikler, harika oynadın! Rövanşa her zaman hazırım.',
    'Çok iyi galibiyet, taktiklerini takdir ettim!',
  ]);
}

/** Kullanıcı sohbetten bota mesaj yazdığında kısa, samimi yanıt */
export function getBotReplyToUserChat(userText: string): string {
  const lower = userText.toLocaleLowerCase('tr-TR');

  if (/(selam|merhaba|slm|mrb|hey|naber)/.test(lower)) {
    return pickRandom([
      'Selam! Keyifli bir maç olsun.',
      'Merhaba! Tahtada görüşürüz, başarılar.',
    ]);
  }
  if (/(iyi oyun|gg|tebrik|eline sağlık|güzel maç|teşekkür)/.test(lower)) {
    return pickRandom([
      'Teşekkürler, çok keyifli bir maç oluyor!',
      'Ben teşekkür ederim, güzel mücadele!',
    ]);
  }
  if (/(zor|kolay|güçlü|hızlı)/.test(lower)) {
    return pickRandom([
      'Her hamlede en iyi devam yolunu arıyorum!',
      'Dilersen lobiden farklı bir zorluk seviyesi de deneyebilirsin.',
    ]);
  }

  return pickRandom([
    'Anlaşıldı, şimdi sıradaki hamleye odaklanalım!',
    'Güzel sohbet, bakalım tahtada kim üstünlük kuracak.',
    'Katılıyorum! Bakalım bu pozisyondan ne çıkacak.',
  ]);
}
