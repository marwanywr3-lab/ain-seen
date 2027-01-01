/** Verify that the public bank holds nothing of the reverted update, and that its medical and later categories are those of the bundled bank. */
export function verifyCategoryRollback(published, local) {
  const newCategory = (id) => /^c(?:13[5-9]|14\d)$/.test(id);
  if (published.some((q) => newCategory(q.categoryId) || (q.id >= 360000 && q.id <= 363284))) {
    throw Error('The published bank still contains questions from the reverted category update');
  }
  const names = new Map(local.map((q) => [q.categoryId, q.category]));
  for (const [id, name] of names) {
    if (id !== 'c98' && id !== 'c99' && !/^c1[5-9]\d$/.test(id)) continue;
    const rows = published.filter((q) => q.categoryId === id);
    if (!rows.length || rows.some((q) => q.category !== name)) throw Error(`Category ${id} is missing or has another name`);
  }
  const revertedStoryQuestions = new Set(["لماذا أراد النظام الملكي إخفاء سر عائلة ريس داخل الأسوار؟", "لماذا اختار إروين أن يقود هجومًا انتحاريًا ضد العملاق الوحش في شيغانشينا؟", "لماذا كان القبو في منزل غريشا هدفًا حاسمًا لفيلق الاستطلاع؟", "ما الحقيقة التي كشفتها صورة عائلة غريشا في القبو عن العالم خارج الأسوار؟", "لماذا قررت هيستوريا تحطيم الحقنة بدل التحول والتهام إيرين؟", "ما الذي أتاح لفيلق الاستطلاع إدخال جنوده إلى ليبيريو قبل الهجوم؟", "كيف مكّن لمس إيرين لعملاق دينا فريتز من توجيه العمالقة؟", "لماذا لم يستطع زيك تنفيذ خطة التعقيم بقوته وحدها؟", "كيف استُخدمت ذكريات غريشا لتقويض اعتقاد زيك أن إيرين ضحية تلاعب أبيه؟", "لماذا كان تهديد العملاق الضخم حاسمًا في معركة استعادة شيغانشينا؟", "كيف مهّد التمرد داخل الأسوار لوصول هيستوريا إلى العرش؟", "لماذا طلب فلوخ إعدام أونيانكوبون بعد سيطرة الييغريين؟", "لماذا أخفى غريشا معرفته بالعالم الخارجي عن إيرين في طفولته؟", "لماذا شكّل احتفاظ أرمين بقدرته على التفكير قرب العملاق الضخم جزءًا من خطة إيقافه؟", "لماذا كان اكتشاف أن العمالقة داخل الأسوار بشرًا سابقين صدمة لفيلق الاستطلاع؟", "ما الذي جعل اعتراف راينر وبيرتولت فوق السور نقطة تحول في الصراع؟", "لماذا أرادت مارلي استعادة العملاق المؤسس من جزيرة باراديس؟", "لماذا أُرسلت مجموعة المحاربين الأطفال إلى باراديس بدل جيش غزو كامل؟", "لماذا أصبحت قوة العمالقة أقل ضمانًا لتفوق مارلي العسكري؟", "لماذا كان وصول الفيلق إلى البحر نهاية مرحلة وبداية صراع جديد؟", "ما الذي جعل اتفاق زيك المعلن مع باراديس مختلفًا عن غايته الحقيقية؟", "لماذا قاد ليفاي عملية اختيار من يُحقن بالمصل إلى خلاف مع إيرين وميكاسا؟", "كيف استُخدمت براميل الخمر في خطة زيك للسيطرة على قادة الجيش؟"]);
  if (published.some((q) => q.categoryId === "c48" && revertedStoryQuestions.has(q.question))) throw Error("A reverted story question is still active");
}
