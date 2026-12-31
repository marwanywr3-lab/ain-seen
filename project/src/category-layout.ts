// The order here is the order players see. A category missing from every group appears under «أخرى».
// `open` lists the open categories (the host judges them) that belong with a group: cars with the motor and other sports, film stories with films.
export const layout: readonly { id: string; name: string; icon: string; ids: readonly string[]; open?: readonly string[] }[] = [
  { id: "islamic", name: "إسلاميات", icon: "🕌", ids: ["c03", "c07", "c15", "c16", "c30", "c130", "c131", "c132", "c133", "c134"] },
  { id: "saudi", name: "السعودية", icon: "🌴", ids: ["c04", "c05", "c06", "c08", "c10", "c21", "c36", "c76", "c82", "c83"] },
  { id: "gulf", name: "الخليج", icon: "🐪", ids: ["c73", "c74", "c09", "c31", "c29", "c75", "c84"] },
  { id: "world", name: "دول وجغرافيا", icon: "🌍", ids: ["c01", "c13", "c17", "c102", "c103", "c104", "c33", "c34", "c18", "c28", "c77", "c78", "c79", "c96", "c80", "c81", "c85"] },
  { id: "knowledge", name: "تاريخ ولغة", icon: "📚", ids: ["c135", "c136", "c137", "c101", "c02", "c32", "c37", "c86", "c87"] },
  { id: "nature", name: "طبيعة وحيوانات", icon: "🦁", ids: ["c105"] },
  { id: "science", name: "العلوم", icon: "🔬", ids: ["c100", "c98", "c138", "c139"] },
  { id: "university", name: "التخصصات الجامعية", icon: "🎓", ids: ["c143", "c144", "c145", "c146", "c147", "c148"] },
  { id: "challenges", name: "التحديات اللغوية والشخصيات", icon: "💬", ids: ["c140", "c141", "c142", "c149"] },
  { id: "football", name: "كورة", icon: "⚽", ids: ["c107", "c57", "c58", "c59", "c108", "c109", "c110", "c111", "c112", "c122", "c113", "c114", "c115", "c116", "c117", "c118", "c119", "c120", "c121", "c123", "c124", "c44", "c126", "c127", "c128", "c129", "c125", "c67", "c68"] },
  { id: "sports", name: "سيارات ورياضات", icon: "🏎️", ids: ["c43", "c41", "c62"], open: ["cars"] },
  { id: "shops", name: "متاجر وماركات", icon: "🛍️", ids: ["c20", "c97", "c35", "c22", "c26", "c27", "c23", "c69", "c70", "c71"] },
  { id: "games", name: "ألعاب وكرتون", icon: "🎮", ids: ["c39", "c40", "c42", "c14", "c45", "c46", "c61", "c72", "c95", "c88", "c93"] },
  { id: "anime", name: "أنمي", icon: "🍥", ids: ["c47", "c48", "c49", "c66"] },
  { id: "screen", name: "أفلام ومسلسلات", icon: "🎬", ids: ["c50", "c51", "c52", "c53", "c54", "c60", "c55", "c56", "c63", "c64", "c65", "c89", "c90", "c91", "c92"], open: ["plot"] },
  { id: "tech", name: "تقنية وطيران", icon: "💻", ids: ["c11", "c12", "c106", "c38", "c24"] },
];
/** A category among «إسلاميات»: its questions carry an explanation with a source, and a report of their own. */
export const isIslamic = (category: { id: string; group?: string }): boolean =>
  (category.group || layout.find((g) => g.ids.includes(category.id))?.id) === "islamic";
