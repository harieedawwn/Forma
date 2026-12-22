/** Đáp án của một mã đề. p1: 'A'..'D' · p2: 4 ký tự Đ/S mỗi câu · p3: số, dấu phẩy thập phân. */
export interface Key { p1: string[]; p2: string[]; p3: string[] }
/** Câu ở mã đề ứng với câu q (từ 0) của đề gốc; perm[i] = ý gốc (0..3) đang nằm ở vị trí i. */
export interface MapItem { q: number; perm: number[] }
export interface CodeMap { p1: MapItem[]; p2: MapItem[]; p3: MapItem[] }
export interface Struct { n1: number; n2: number; n3: number }
export interface ScoreRule { p1: number; p2: [number, number, number, number]; p3: number }

export type ZoneType = 'digits' | 'choices' | 'yesno' | 'decimal' | 'custom'
export type Role = 'sbd' | 'code' | 'p1' | 'p2' | 'p3' | 'none'
/** Toạ độ chuẩn hoá 0..1 theo bề rộng / bề cao trang. */
export interface Zone {
  name: string; type: ZoneType; role: Role
  /** số thứ tự câu đầu tiên trong vùng (từ 0) */
  from: number
  x: number; y: number; w: number; h: number; rows: number; cols: number
}
export interface Template {
  id: string; name: string
  /** tỉ lệ cao / rộng của trang */
  ratio: number
  /** tâm 4 ô vuông góc: trên-trái, trên-phải, dưới-trái, dưới-phải */
  marks: [number, number][]
  /** bán kính ô tô / bề rộng trang */
  r: number
  zones: Zone[]
  struct: Struct; sbdDigits: number; codeDigits: number
  image?: string
}

export interface ShuffleOpts { count: number; start: string; questions: boolean; options: boolean; lockQ: string[]; lockO: string[]; header: boolean; seed?: string; customCodes?: string[] }
export interface PlanData { code: string; order: number[]; perms: Record<string, number[]> }

export interface Exam {
  id: string; name: string; subject: string; minutes: number; at: number
  department?: string
  org?: string
  schoolYear?: string
  examType?: string
  struct: Struct; score: ScoreRule
  codes: Record<string, Key>
  maps?: Record<string, CodeMap>
  origin?: Key
  /** 'auto' = phiếu Forma tự vẽ theo số câu, còn lại là id mẫu phiếu */
  sheet: string; sbdDigits: number; codeDigits: number
  classId?: string
  docName?: string
  plans?: PlanData[]
  /** đã in hoặc tải: giữ nguyên cách đảo để đáp án luôn khớp bản giấy */
  locked?: boolean
  opts: ShuffleOpts
  /** đáp án sửa tay cho đề gốc, khoá = id câu */
  keyFix?: Record<string, string>
}
export type Flag = { part: 'sbd' | 'code' | 'p1' | 'p2' | 'p3'; i: number; why: 'faint' | 'multi' | 'blank' | 'erase' | 'format' }
export interface Reading {
  sbd: string; code: string
  /** p1: '' | 'A' | 'AB' · p2: 4 ký tự Đ S - * · p3: chuỗi số */
  p1: string[]; p2: string[]; p3: string[]; flags: Flag[]
}
export interface Paper extends Reading { id: string; examId: string; at: number; sheet: string; checked?: boolean; hasImage: boolean }
export interface Student { sbd: string; name: string }
export interface ClassRoom { id: string; name: string; students: Student[] }

export type BankType = 'mc' | 'tf' | 'sa'
export type BankGrade = '10' | '11' | '12' | ''
export interface BankMedia { ext: string; data: Uint8Array }
export interface BankQuestion {
  id: string
  type: BankType
  grade?: BankGrade
  subject: string
  chapter: string
  lesson: string
  answer: string
  blocksXml: string
  media?: Record<string, BankMedia>
  previewHtml: string
  searchText: string
  createdAt: number
}
