const ar = (n: number) => n.toLocaleString("ar-SA");
const whole = (n: number) => (n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : `${ar(n)} دقائق`);
/** A time in quarters of a minute, in words: «دقيقة ونصف», «دقيقتين إلا ربع». */
export function minutesText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  switch (seconds % 60) {
    case 0: return whole(minutes);
    case 15: return `${whole(minutes)} وربع`;
    case 30: return `${whole(minutes)} ونصف`;
    case 45: return `${whole(minutes + 1)} إلا ربع`;
    default: return `${ar(seconds)} ثانية`;
  }
}
