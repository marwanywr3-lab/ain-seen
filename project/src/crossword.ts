// «كلمات متقاطعة»: lays short, filled-in words across a hidden one, so that some of its letters show.

/** `grid` holds one text per row, read from the right. A space is no cell, and HIDDEN a letter still to be found. */
export interface Cross {
  grid: string[];
  /** The row of the hidden word, or its column when it runs down. */
  line: number;
  down?: boolean;
}
export const HIDDEN = "؟";
/** The letters as a crossword has them: every alef is the same one. */
export const crossLetters = (word: string): string[] => [...word.normalize("NFC").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا")];
export const crossable = (word: string): boolean => /^[ء-غف-ي]+$/.test(word) && crossLetters(word).length >= 3 && crossLetters(word).length <= 12;

/** Known words of three to five letters to cross with. */
export const fillers: readonly string[] = "قمر تمر جمل نمر بحر عسل ذهب قلم ثلج ملح خبز لبن فيل قرد أرز سيف نهر جبل كلب حوت بصل موز شمس مطر كرة ورد خيل طبل ساعة هلال كتاب قهوة شاهي نجمة سمكة نخلة زرافة أرنب ثعلب عقرب حمار حصان دجاج تفاح ليمون بطيخ رمان زيتون مفتاح كرسي سرير باب مطبخ حليب بيضة مسجد منبر صيام زكاة كعبة سحور فطور عيد ربيع شتاء صيف خريف جمعة أحمر أزرق أخضر أصفر طبيب معلم نجار خباز خياط طيار سائق حارس لاعب ملعب هدف مصر قطر لندن دبي مكة جدة أبها حائل تبوك باريس طائر نملة نحلة ذبابة فراشة ضفدع غراب صقر حمامة بطة غزال ذئب أسد تمساح خفاش طاووس بطريق جرادة نعامة ببغاء قنفذ سنجاب فهد وشاح مظلة مرآة مصباح ثلاجة غسالة مكيف تلفاز حاسوب هاتف طائرة سفينة قطار دراجة غواصة صاروخ إسعاف جمجمة حنجرة معدة قلب كبد رئة كلية شريان حديد نحاس زئبق لؤلؤ بترول كبسة مطبق مرقوق جريش سليق كنافة فلافل حمص سوشي بيتزا هيل قرفة نعناع نجران جازان بغداد دمشق بيروت مسقط طوكيو مدريد برلين تركيا زلزال بركان إعصار صحراء جزيرة شلال خريطة بوصلة عطارد قصيدة رواية قاموس متحف مكتبة غيم غزل ظرف ظبي ضوء ضيف خشب ثوم ثوب ذيل ذرة شيخ غابة فستق كعك وطن وزير يمين يوم ميناء مئذنة رئيس بئر سؤال رؤية ماء سماء دواء حذاء فئة لوح هدية حظ عطر مزرعة".split(" ");
const shortWords = fillers.map((word) => crossLetters(word).join(""));

/** The same numbers for the same seed, so a question looks alike everywhere. */
function dice(seed: number) {
  let n = (Math.imul(seed, 2654435761) ^ 0x9e3779b9) >>> 0;
  return (size: number) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return (n >>> 8) % size;
  };
}
/** How many letters of the word show: about half of an easy one, one or two of a hard one. */
const shownCount = (length: number, points: number) => (points === 200 ? Math.max(1, Math.floor(length / 2)) : points === 400 ? (length > 3 ? 2 : 1) : length > 7 ? 2 : 1);

export function layCross(word: string, points: number, seed: number): Cross {
  const letters = crossLetters(word), roll = dice(seed);
  const start = word.startsWith("ال") && letters.length > 5 ? 2 : 0;
  const crossing: { at: number; word: string; before: number }[] = [];
  const places = letters.map((_, i) => i).filter((i) => i >= start);
  while (crossing.length < shownCount(letters.length, points) && places.length) {
    const at = places.splice(roll(places.length), 1)[0]!;
    // Words side by side would make others by accident.
    if (crossing.some((c) => Math.abs(c.at - at) < 2)) continue;
    // It begins or ends at the hidden word and never passes through it: two words through each other would draw a cross.
    const fits = shortWords.filter((w) => w !== letters.join("") && (w.startsWith(letters[at]!) || w.endsWith(letters[at]!)) && crossing.every((c) => c.word !== w));
    if (!fits.length) continue;
    const chosen = fits[roll(fits.length)]!;
    const spots = [...chosen].flatMap((letter, i) => (letter === letters[at] && (i === 0 || i === chosen.length - 1) ? [i] : []));
    crossing.push({ at, word: chosen, before: spots[roll(spots.length)]! });
  }
  const above = Math.max(0, ...crossing.map((c) => c.before));
  const below = Math.max(0, ...crossing.map((c) => c.word.length - 1 - c.before));
  const rows = Array.from({ length: above + 1 + below }, () => letters.map(() => " "));
  rows[above] = letters.map(() => HIDDEN);
  for (const c of crossing) [...c.word].forEach((letter, i) => { rows[above - c.before + i]![c.at] = letter; });
  // A long word fits the screen only across.
  if (letters.length <= 6 && roll(2)) return { grid: letters.map((_, i) => rows.map((row) => row[i]!).join("")), line: above, down: true };
  return { grid: rows.map((row) => row.join("")), line: above };
}
/** Four words of the same length, the answer among them, for the places that only know choices. */
export function crossOptions(word: string, seed: number, words: readonly string[] = fillers): string[] {
  const roll = dice(seed + 7), size = crossLetters(word).length, off = (w: string) => Math.abs(crossLetters(w).length - size);
  const pool = words.filter((w) => w !== word).map((w) => ({ w, rank: off(w) * 1000 + roll(1000) })).sort((a, b) => a.rank - b.rank);
  const options = pool.slice(0, 3).map((p) => p.w);
  options.splice(roll(4), 0, word);
  return options;
}
