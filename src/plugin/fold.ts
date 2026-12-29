/** Lower case, without Vietnamese marks, so that "tieu de" finds "Tiêu đề". */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");
