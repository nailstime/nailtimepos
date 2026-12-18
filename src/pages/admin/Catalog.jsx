import "./Catalog.css"
import { useEffect, useRef, useState } from "react"
import { supabase } from "../../lib/supabase"
import { baht, bangkokDateTime } from "../../lib/format"
import { useAppDialog } from "../../components/AppDialog.jsx"
import SettingsBackLink from "../../components/SettingsBackLink.jsx"

export default function Catalog() {
  const { prompt: openPrompt, confirm: openConfirm } = useAppDialog()
  const [services, setServices] = useState([])
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [promotions, setPromotions] = useState([])
  const [form, setForm] = useState({ kind: "service", category_id: "", name: "", price: "", counts: true })
  const [promotionForm, setPromotionForm] = useState({ name: "", discount_type: "percent", discount_value: "", min_subtotal: "" })
  const [error, setError] = useState("")
  const [selectedProductId, setSelectedProductId] = useState(null)
  const [productHistory, setProductHistory] = useState(null)
  const [historyLoading, setHistoryLoading] = useState(false)

  const catalogRef = useRef(null)
  const [section, setSection] = useState('service')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [status, setStatus] = useState('')

  function clearFilters() {
    setQuery('')
    setCategoryFilter('')
    setStatus('')
  }

  function changeSection(next) {
    if (section === next) return
    catalogRef.current.scrollIntoView({ block: 'start' })
    setSection(next)
    clearFilters()
    setError('')
    setCreating(false)
    setForm({ kind: next, category_id: '', name: '', price: '', counts: true })
  }

  async function load() {
    const results = await Promise.all([
      supabase.from("services").select("*").order("sort_order"),
      supabase.from("products").select("*").order("name"),
      supabase.from("catalog_categories").select("*").order("sort_order").order("name"),
      supabase.rpc("promotion_list"),
    ])
    setLoading(false)
    const failed = results.find((result) => result.error)
    if (failed) return setError(failed.error.message)
    const [{ data: sv }, { data: pd }, { data: ct }, { data: pr }] = results
    setServices(sv || []); setProducts(pd || []); setCategories(ct || []); setPromotions(pr || [])
    setError("")
  }
  useEffect(() => { load() }, [])

  async function add() {
    if (!form.name.trim()) return setError('กรุณาระบุชื่อรายการ')
    if (!/^\d+(?:\.\d{1,2})?$/.test(form.price.trim()) || Number(form.price) > 1000000) {
      return setError('กรอกราคาตั้งแต่ 0 ถึง 1,000,000 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง')
    }
    setBusy(true)
    const { error: createError } = await supabase.rpc("catalog_create", {
      p_kind: form.kind,
      p_name: form.name.trim(),
      p_price: Number(form.price),
      p_counts_toward_points: form.counts,
      p_category: form.category_id || null,
    })
    setBusy(false)
    if (createError) return setError(createError.message)
    setCreating(false)
    clearFilters()
    setForm({ ...form, name: "", price: "" })
    load()
  }

  async function addPromotion() {
    const name = promotionForm.name.trim()
    const value = Number(promotionForm.discount_value)
    const minimum = promotionForm.min_subtotal === '' ? 0 : Number(promotionForm.min_subtotal)
    if (!name) return setError('กรุณาระบุชื่อโปรโมชัน')
    if (!Number.isFinite(value) || value <= 0 || (promotionForm.discount_type === 'percent' && value > 100)) {
      return setError(promotionForm.discount_type === 'percent' ? 'ส่วนลดเปอร์เซ็นต์ต้องมากกว่า 0 และไม่เกิน 100' : 'กรุณาระบุส่วนลดเป็นจำนวนเงินที่มากกว่า 0')
    }
    if (!Number.isFinite(minimum) || minimum < 0) return setError('ยอดขั้นต่ำต้องเป็น 0 หรือมากกว่า')
    setError('')
    setBusy(true)
    const { error: rpcError } = await supabase.rpc('promotion_create', {
      p_name: name,
      p_discount_type: promotionForm.discount_type,
      p_discount_value: value,
      p_min_subtotal: minimum,
    })
    setBusy(false)
    if (rpcError) return setError(rpcError.message)
    setCreating(false)
    setPromotionForm({ name: '', discount_type: 'percent', discount_value: '', min_subtotal: '' })
    load()
  }

  async function togglePromotion(promotion) {
    setError('')
    const { error: rpcError } = await supabase.rpc('promotion_toggle', { p_promotion: promotion.id })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function deletePromotion(promotion) {
    const confirmed = await openConfirm({
      title: 'ลบโปรโมชันถาวร',
      description: `“${promotion.name}” จะไม่สามารถเลือกใช้กับบิลใหม่ได้อีก\n\nบิลเก่าจะยังแสดงชื่อและส่วนลดเดิมครบถ้วน`,
      confirmLabel: 'ลบโปรโมชัน',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
    })
    if (!confirmed) return
    setError('')
    const { error: rpcError } = await supabase.rpc('promotion_delete', { p_promotion: promotion.id })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function updatePromotion(promotion, draft) {
    const name = draft.name.trim()
    const value = Number(draft.discount_value)
    const minimum = draft.min_subtotal === '' ? 0 : Number(draft.min_subtotal)
    if (!name) return setError('กรุณาระบุชื่อโปรโมชัน')
    if (!Number.isFinite(value) || value <= 0 || (draft.discount_type === 'percent' && value > 100)) return setError('ข้อมูลส่วนลดไม่ถูกต้อง')
    if (!Number.isFinite(minimum) || minimum < 0) return setError('ยอดขั้นต่ำต้องเป็น 0 หรือมากกว่า')
    setError('')
    const { error: rpcError } = await supabase.rpc('promotion_update', {
      p_promotion: promotion.id,
      p_name: name,
      p_discount_type: draft.discount_type,
      p_discount_value: value,
      p_min_subtotal: minimum,
    })
    if (rpcError) {
      setError(rpcError.message)
      return false
    }
    await load()
    return true
  }

  async function toggleCounts(table, it) {
    setError("")
    const { error: rpcError } = await supabase.rpc("catalog_toggle", {
      p_kind: table === "services" ? "service" : "product",
      p_item: it.id,
      p_field: "counts_toward_points",
    })
    if (rpcError) return setError(rpcError.message)
    load()
  }
  async function toggleActive(table, it) {
    setError("")
    const { error: rpcError } = await supabase.rpc("catalog_toggle", {
      p_kind: table === "services" ? "service" : "product",
      p_item: it.id,
      p_field: "active",
    })
    if (rpcError) return setError(rpcError.message)
    load()
  }
  async function deleteCatalogItem(table, it) {
    const kind = table === 'services' ? 'service' : 'product'
    const confirmed = await openConfirm({
      title: `ลบ${kind === 'service' ? 'บริการ' : 'สินค้า'}ถาวร`,
      description: `“${it.name}” จะหายจากระบบทันที\n\nลบได้เฉพาะรายการที่ยังไม่มีประวัติบิลหรือสต็อกเท่านั้น หากเคยใช้งานแล้วให้กด “ปิด” แทน`,
      confirmLabel: 'ลบถาวร',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
    })
    if (!confirmed) return
    setError('')
    const { error: rpcError } = await supabase.rpc('catalog_delete', { p_kind: kind, p_item: it.id })
    if (rpcError) return setError(rpcError.message)
    load()
  }
  async function updateCatalogItem(table, it, draft) {
    const name = draft.name.trim()
    const variable = table === "services" && it.price_mode === "variable"
    const price = Number(variable ? draft.min_price : draft.price)
    if (!name) return setError("กรุณาระบุชื่อรายการ")
    if (!Number.isFinite(price) || price < 0) return setError("ราคาต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป")
    setError("")
    const { error: rpcError } = await supabase.rpc("catalog_update", {
      p_kind: table === "services" ? "service" : "product",
      p_item: it.id,
      p_name: name,
      p_price: price,
      ...(variable ? { p_max_price: Number(draft.max_price) } : {}),
      p_counts_toward_points: draft.counts_toward_points,
      p_category: draft.category_id || null,
      p_duration: table === "services" ? Number(draft.duration) : null,
    })
    if (rpcError) {
      setError(rpcError.message)
      return false
    }
    if (table === 'services' && Boolean(draft.is_bookable) !== Boolean(it.is_bookable)) {
      const { error: bookingError } = await supabase.rpc('catalog_set_booking_visibility', {
        p_service: it.id,
        p_is_bookable: Boolean(draft.is_bookable),
      })
      if (bookingError) {
        setError(bookingError.message)
        return false
      }
    }
    await load()
    return true
  }
  async function receiveStock(p) {
    const qtyInput = await openPrompt({
      title: 'รับสินค้าเข้าสต็อก',
      description: `${p.name} มีคงเหลือปัจจุบัน ${p.stock_qty} ชิ้น`,
      label: 'จำนวนที่รับเข้า',
      initialValue: '10',
      placeholder: '0',
      inputMode: 'numeric',
      required: true,
      confirmLabel: 'ยืนยันรับสินค้า',
      helperText: 'จำนวนนี้จะถูกบวกเข้ากับสต็อกปัจจุบัน',
      validate: (value) => {
        const amount = Number(value)
        if (!Number.isInteger(amount) || amount <= 0) return 'กรุณากรอกจำนวนเต็มที่มากกว่า 0'
        return null
      },
    })
    if (qtyInput === null) return
    const qty = Number(qtyInput)
    const note = await openPrompt({
      title: 'รายละเอียดการรับเข้า',
      description: `${p.name} · รับเข้า ${qty} ชิ้น`,
      label: 'แหล่งที่มา / หมายเหตุ',
      placeholder: 'เช่น ซื้อเพิ่มจากร้าน ABC',
      required: true,
      maxLength: 500,
      confirmLabel: 'ตรวจสอบรายการ',
      validate: (value) => value.trim().length >= 2 ? null : 'กรุณาระบุรายละเอียดอย่างน้อย 2 ตัวอักษร',
    })
    if (note === null) return
    const confirmed = await openConfirm({
      title: 'ยืนยันรับสินค้าเข้า',
      description: `${p.name}\nสต็อก ${p.stock_qty} → ${Number(p.stock_qty) + qty} ชิ้น\n${note.trim()}`,
      confirmLabel: 'ยืนยันรับเข้า',
      cancelLabel: 'กลับไปแก้ไข',
    })
    if (!confirmed) return
    setError("")
    const { error: rpcError } = await supabase.rpc("receive_stock", { p_product: p.id, p_qty: qty, p_note: note.trim() })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function adjustStock(p) {
    const qtyInput = await openPrompt({
      title: 'ตัดสต็อก',
      description: `${p.name} · คงเหลือ ${p.stock_qty} ชิ้น`,
      label: 'จำนวนที่ต้องการตัดออก',
      placeholder: '0',
      inputMode: 'numeric',
      required: true,
      confirmLabel: 'ถัดไป',
      helperText: 'ใช้สำหรับสินค้าชำรุด สูญหาย หรือจำนวนคลาดเคลื่อน',
      validate: (value) => {
        const amount = Number(value)
        if (!Number.isInteger(amount) || amount <= 0) return 'กรุณากรอกจำนวนเต็มที่มากกว่า 0'
        if (amount > Number(p.stock_qty)) return `ตัดได้ไม่เกิน ${p.stock_qty} ชิ้น`
        return null
      },
    })
    if (qtyInput === null) return
    const qty = Number(qtyInput)
    const reason = await openPrompt({
      title: 'เหตุผลการตัดสต็อก',
      description: `${p.name} · ตัดออก ${qty} ชิ้น`,
      label: 'เหตุผล',
      placeholder: 'เช่น สินค้าชำรุด 2 ชิ้น',
      required: true,
      maxLength: 500,
      confirmLabel: 'ตรวจสอบรายการ',
      validate: (value) => value.trim().length >= 2 ? null : 'กรุณาระบุเหตุผลอย่างน้อย 2 ตัวอักษร',
    })
    if (reason === null) return
    const confirmed = await openConfirm({
      title: 'ยืนยันตัดสต็อก',
      description: `${p.name}\nสต็อก ${p.stock_qty} → ${Number(p.stock_qty) - qty} ชิ้น\nเหตุผล: ${reason.trim()}`,
      confirmLabel: 'ยืนยันตัดสต็อก',
      cancelLabel: 'กลับไปแก้ไข',
      tone: 'danger',
    })
    if (!confirmed) return
    setError("")
    const { error: rpcError } = await supabase.rpc("adjust_stock", { p_product: p.id, p_qty_change: -qty, p_note: reason.trim() })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function openProductDetail(product) {
    setSelectedProductId(product.id)
    setProductHistory(null)
    setHistoryLoading(true)
    const { data, error: rpcError } = await supabase.rpc('get_product_stock_history', { p_product_id: product.id })
    setHistoryLoading(false)
    if (rpcError) return
    setProductHistory(data?.movements || [])
  }

  function closeProductDetail() {
    setSelectedProductId(null)
    setProductHistory(null)
  }

  const categoriesFor = (kind) => categories.filter((category) => category.kind === kind)
  const categoryName = (categoryId) => categories.find((category) => category.id === categoryId)?.name || ''

  async function createCategory(kind) {
    const name = await openPrompt({
      title: `เพิ่มหมวด${kind === 'service' ? 'บริการ' : 'สินค้า'}`,
      label: 'ชื่อหมวดหมู่',
      placeholder: kind === 'service' ? 'เช่น เล็บมือ' : 'เช่น สีทาเล็บ',
      required: true,
      maxLength: 80,
      confirmLabel: 'เพิ่มหมวดหมู่',
      validate: (value) => value.trim().length ? null : 'กรุณาระบุชื่อหมวดหมู่',
    })
    if (name === null) return
    setError('')
    const { error: rpcError } = await supabase.rpc('catalog_category_create', { p_kind: kind, p_name: name.trim() })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function renameCategory(category) {
    const name = await openPrompt({
      title: `เปลี่ยนชื่อหมวด ${category.name}`,
      label: 'ชื่อหมวดหมู่',
      initialValue: category.name,
      required: true,
      maxLength: 80,
      confirmLabel: 'บันทึกชื่อ',
      validate: (value) => value.trim().length ? null : 'กรุณาระบุชื่อหมวดหมู่',
    })
    if (name === null || name.trim() === category.name) return
    setError('')
    const { error: rpcError } = await supabase.rpc('catalog_category_rename', { p_category: category.id, p_name: name.trim() })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  async function deleteCategory(category) {
    const confirmed = await openConfirm({
      title: `ลบหมวด ${category.name}`,
      description: 'รายการในหมวดนี้จะไม่ถูกลบ แต่จะกลับไปอยู่ใน “ยังไม่จัดหมวด”',
      confirmLabel: 'ลบหมวดหมู่',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
    })
    if (!confirmed) return
    setError('')
    const { error: rpcError } = await supabase.rpc('catalog_category_delete', { p_category: category.id })
    if (rpcError) return setError(rpcError.message)
    load()
  }

  const isService = section === 'service'
  const listView = isService || section === 'product'
  const items = isService ? services : products
  const itemLabel = isService ? 'บริการ' : 'สินค้า'
  const createLabel = listView ? 'เพิ่ม' + itemLabel : 'เพิ่มโปรโมชัน'
  const tabs = [
    ['service', 'บริการ', services.length],
    ['product', 'สินค้า', products.length],
    ['category', 'หมวดหมู่', categories.length],
    ['promotion', 'โปรโมชัน', promotions.length],
  ]
  const visibleItems = items.filter(item => {
    if (!item.name.toLowerCase().includes(query.trim().toLowerCase())) return false
    if (categoryFilter && (item.category_id || 'none') !== categoryFilter) return false
    const active = isService ? item.is_active : item.active
    if (status === 'active') return active
    if (status === 'inactive') return !active
    if (status === 'bookable') return item.is_bookable
    if (status === 'low') return Number(item.stock_qty) <= Number(item.low_stock_alert)
    return true
  })

  const selectedProduct = products.find((p) => p.id === selectedProductId) || null

  const mvTypeMeta = {
    purchase: { label: 'รับเข้า',    cls: 'badge-success' },
    sale:     { label: 'ขาย',        cls: 'badge-rose' },
    adjust:   { label: 'ปรับสต็อก', cls: 'badge-neutral' },
    void:     { label: 'ยกเลิก',    cls: 'badge-neutral' },
  }

  return (
    <>
    {selectedProductId && (
      <>
        <div className="fixed inset-0 z-40 bg-ink/20" onClick={closeProductDetail} />
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col bg-white shadow-xl sm:max-w-md">
          <div className="flex items-start justify-between border-b border-mist px-5 py-4">
            <div className="min-w-0 pr-3">
              <p className="page-eyebrow text-xs">สินค้า</p>
              <h2 className="mt-0.5 truncate text-lg font-semibold leading-snug">{selectedProduct?.name}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="font-bold tabular-nums" style={{ color: 'var(--color-rose-deep)' }}>฿{baht(selectedProduct?.price)}</span>
                {selectedProduct && (
                  <span className={"rounded-full px-2.5 py-1 text-xs font-bold " + (Number(selectedProduct.stock_qty) <= Number(selectedProduct.low_stock_alert) ? "bg-danger/10 text-danger" : "bg-success/10 text-success")}>
                    stock {selectedProduct.stock_qty}
                  </span>
                )}
                {selectedProduct && !selectedProduct.active && <span className="badge-neutral">ปิดแล้ว</span>}
              </div>
            </div>
            <button onClick={closeProductDetail} aria-label="ปิด" className="btn-ghost min-h-9 shrink-0 px-3 text-base leading-none">×</button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <p className="px-5 pb-2 pt-4 text-sm font-bold" style={{ color: 'var(--color-ink)' }}>ประวัติเคลื่อนไหวสต็อก</p>
            {historyLoading && <p className="px-5 py-6 text-sm" style={{ color: 'var(--color-sage-gray)' }}>กำลังโหลด…</p>}
            {!historyLoading && productHistory?.length === 0 && (
              <div className="empty-state mx-5 my-3">ยังไม่มีประวัติการเคลื่อนไหว</div>
            )}
            {!historyLoading && productHistory?.map((mv) => (
              <div key={mv.id} className="border-b border-mist px-5 py-3 last:border-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className={(mvTypeMeta[mv.type]?.cls || 'badge-neutral')}>{mvTypeMeta[mv.type]?.label || mv.type}</span>
                    <span className={"text-sm font-bold tabular-nums " + (mv.qty > 0 ? "text-success" : "text-danger")}>
                      {mv.qty > 0 ? '+' : ''}{mv.qty}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs" style={{ color: 'var(--color-sage-gray)' }}>{bangkokDateTime(mv.created_at)}</span>
                </div>
                <div className="mt-1.5 space-y-0.5 text-xs" style={{ color: 'var(--color-sage-gray)' }}>
                  {mv.staff_name && <p>{mv.staff_name}</p>}
                  {mv.order_no && <p>บิล #{mv.order_no}{mv.member_name ? ` · ${mv.member_name}` : ''}</p>}
                  {mv.note && <p className="italic">{mv.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </>
    )}
    <div className="catalog w-full -mt-5 sm:-mt-7 lg:-mt-8" ref={catalogRef}>
      <header className="catalog-header pt-5 sm:pt-7 lg:pt-8">
        <SettingsBackLink />
        <div className="catalog-heading">
          <h1 className="page-title">บริการและสินค้า</h1>
          {section !== 'category' && <button className="btn-rose gap-2" disabled={busy}
            aria-expanded={creating} onClick={() => {
              if (!creating) catalogRef.current.scrollIntoView({ block: 'start' })
              setCreating(!creating)
              setError('')
            }}>
            <span className="text-xl font-normal" aria-hidden="true">{creating ? '−' : '+'}</span>{createLabel}
          </button>}
        </div>
        <nav className="catalog-tabs" aria-label="จัดการบริการและสินค้า">
          {tabs.map(([key, title, count]) => <button key={key} type="button" disabled={busy}
            aria-current={section === key ? 'page' : undefined} onClick={() => changeSection(key)}>
            {title}<span>{loading ? '…' : count}</span>
          </button>)}
        </nav>
      </header>
      {error && <p role="alert" className="mb-4 rounded-xl border border-danger/15 bg-danger/5 px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      {listView && creating && <form className="card mb-5 p-5" onSubmit={event => { event.preventDefault(); add() }}>
        <h2 className="section-title">{createLabel}</h2>
        <p className="section-note">เมื่อบันทึกแล้ว รายการจะพร้อมขายที่ POS</p>
        <div className="mt-4 grid gap-3 text-sm font-medium sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">
          <label>ชื่อ{itemLabel}
            <input className="input mt-1" autoFocus required maxLength={160} value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>หมวดหมู่
            <select className="input mt-1" value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
              <option value="">ยังไม่จัดหมวด</option>
              {categoriesFor(section).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>ราคา (บาท)
            <input className="input mt-1" required inputMode="decimal" value={form.price}
              onChange={e => setForm({ ...form, price: e.target.value })} />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="mr-auto flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-rose" checked={form.counts}
              onChange={e => setForm({ ...form, counts: e.target.checked })} />นับยอดสะสม NTime
          </label>
          <button type="button" disabled={busy} onClick={() => { setCreating(false); setError('') }} className="btn-ghost">ยกเลิก</button>
          <button disabled={busy} className="btn-rose">บันทึก{itemLabel}</button>
        </div>
      </form>}
      {listView && <section className="card" aria-label={'รายการ' + itemLabel}>
        <div className="catalog-tools">
          <label className="relative">
            <svg className="absolute left-3 top-3 text-sagegray" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
            </svg>
            <input type="search" className="input pl-10" placeholder={'ค้นหาชื่อ' + itemLabel} aria-label={'ค้นหาชื่อ' + itemLabel}
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <select className="input" aria-label="กรองหมวดหมู่" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
            <option value="">ทุกหมวดหมู่</option>
            <option value="none">ยังไม่จัดหมวด</option>
            {categoriesFor(section).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <select className="input" aria-label="กรองสถานะ" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="">ทุกสถานะ</option>
            <option value="active">เปิดใช้งาน</option>
            <option value="inactive">ปิดใช้งาน</option>
            {isService ? <option value="bookable">จองออนไลน์ได้</option> : <option value="low">สต็อกต่ำ</option>}
          </select>
          <div className="flex items-center gap-3 text-sm text-sagegray" aria-live="polite">
            {loading ? 'กำลังโหลด…' : visibleItems.length + ' รายการ'}
            {(query || status || categoryFilter) && <button className="font-semibold text-rosedeep underline" onClick={clearFilters}>ล้างตัวกรอง</button>}
          </div>
        </div>
        <div className="catalog-line catalog-head">
          <span>ชื่อ{itemLabel} / หมวดหมู่</span><span className="text-right">ราคา (บาท)</span>
          <span>{isService ? 'การจอง' : 'สต็อก'}</span><span>สะสมยอด</span><span>สถานะ</span><span className="text-center">จัดการ</span>
        </div>
        {visibleItems.map(it => <Row key={it.id} it={it} table={isService ? 'services' : 'products'} isProduct={!isService}
          categoryName={categoryName} categoriesFor={categoriesFor} openProductDetail={openProductDetail}
          receiveStock={receiveStock} adjustStock={adjustStock} toggleCounts={toggleCounts} toggleActive={toggleActive}
          updateCatalogItem={updateCatalogItem} deleteCatalogItem={deleteCatalogItem} />)}
        {!loading && !visibleItems.length && <p className="p-10 text-center text-sagegray">
          {items.length ? 'ไม่พบรายการที่ตรงกับเงื่อนไข' : 'ยังไม่มี' + itemLabel}
        </p>}
      </section>}
      {section === "promotion" && <section className="card mb-5 overflow-hidden">
        <div className="border-b border-mist px-5 py-4 sm:px-6">
          <p className="section-title">โปรโมชันและส่วนลด</p>
          <p className="section-note">ส่วนลดจะคำนวณจากยอดก่อนลดใน POS และใช้ได้เพียง 1 โปรโมชันต่อบิล</p>
        </div>
        {creating && <div className="border-b border-mist bg-porcelain/45 p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(180px,1fr)_150px_140px_170px_auto] xl:items-end">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ชื่อโปรโมชัน</span><input className="input" maxLength={160} value={promotionForm.name} onChange={(event) => setPromotionForm({ ...promotionForm, name: event.target.value })} placeholder="เช่น ลดเปิดร้าน" /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">รูปแบบส่วนลด</span><select className="input" value={promotionForm.discount_type} onChange={(event) => setPromotionForm({ ...promotionForm, discount_type: event.target.value })}><option value="percent">เปอร์เซ็นต์ (%)</option><option value="fixed">จำนวนเงิน (บาท)</option></select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">{promotionForm.discount_type === 'percent' ? 'ลดกี่ %' : 'ลดกี่บาท'}</span><input className="input" min="0.01" max={promotionForm.discount_type === 'percent' ? '100' : undefined} inputMode="decimal" value={promotionForm.discount_value} onChange={(event) => setPromotionForm({ ...promotionForm, discount_value: event.target.value })} placeholder={promotionForm.discount_type === 'percent' ? '10' : '100'} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ใช้ได้เมื่อยอดตั้งแต่</span><input className="input" min="0" inputMode="decimal" value={promotionForm.min_subtotal} onChange={(event) => setPromotionForm({ ...promotionForm, min_subtotal: event.target.value })} placeholder="ไม่มีขั้นต่ำ" /></label>
            <button type="button" onClick={addPromotion} disabled={busy} className="btn-rose">บันทึกโปรโมชัน</button>
          </div>
        </div>}
        <div className="px-5 py-2 sm:px-6">
          {promotions.map((promotion) => <PromotionRow key={promotion.id} promotion={promotion}
            togglePromotion={togglePromotion} updatePromotion={updatePromotion} deletePromotion={deletePromotion} />)}
          {promotions.length === 0 && <div className="empty-state my-3">ยังไม่มีโปรโมชัน</div>}
        </div>
      </section>}

      {section === "category" && <section className="card mb-5 p-5 sm:p-6">
        <div><p className="section-title">หมวดหมู่</p><p className="section-note">จัดบริการและสินค้าให้ POS ค้นหาและกรองได้รวดเร็วขึ้น</p></div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {['service', 'product'].map((kind) => {
            const kindCategories = categoriesFor(kind)
            const categoryItems = kind === 'service' ? services : products
            return <div key={kind} className="min-w-0">
              <div className="flex items-center justify-between gap-3"><p className="font-semibold">{kind === 'service' ? 'หมวดบริการ' : 'หมวดสินค้า'}</p><button type="button" onClick={() => createCategory(kind)} className="btn-ghost min-h-9 px-3">เพิ่มหมวด</button></div>
              <div className="mt-3 divide-y divide-mist border-t border-mist">
                {kindCategories.map((category) => <div key={category.id} className="flex min-h-14 items-center gap-2 text-sm font-semibold"><span className="min-w-0 flex-1 break-words">{category.name}</span><span className="text-xs font-medium text-sagegray">{categoryItems.filter((item) => item.category_id === category.id).length} รายการ</span><button type="button" onClick={() => renameCategory(category)} className="rounded-lg px-2 py-2 text-sm text-rosedeep hover:bg-rose/10">แก้ไข</button><button type="button" onClick={() => deleteCategory(category)} className="rounded-lg px-2 py-2 text-sm text-danger hover:bg-danger/5">ลบ</button></div>)}
                {kindCategories.length === 0 && <p className="text-sm text-sagegray">ยังไม่มีหมวดหมู่</p>}
              </div>
            </div>
          })}
        </div>
      </section>}
    </div>
    </>
  )
}

function Row({ it, table, isProduct, categoryName, categoriesFor, openProductDetail,
  receiveStock, adjustStock, toggleCounts, toggleActive, updateCatalogItem, deleteCatalogItem }) {
  const isActive = table === "services" ? it.is_active : it.active
  const isVariablePrice = table === "services" && it.price_mode === "variable"
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState(null)
  const rangeError = isVariablePrice && draft && (
    ![draft.min_price, draft.max_price].every(value => /^\d+(?:\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 1000000)
      ? "กรอกราคาทั้งสองช่องตั้งแต่ 0 ถึง 1,000,000 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง"
      : Number(draft.max_price) < Number(draft.min_price)
        ? "ราคาสูงสุดต้องไม่น้อยกว่าราคาต่ำสุด"
        : ""
  )

  function beginEdit() {
    setDraft({
      name: it.name,
      price: String(it.price ?? 0),
      min_price: String(it.min_price ?? ""),
      max_price: String(it.max_price ?? ""),
      counts_toward_points: Boolean(it.counts_toward_points),
      category_id: it.category_id || '',
      is_bookable: Boolean(it.is_bookable),
      duration: String(it.duration ?? 60),
    })
    setEditing(true)
  }

  async function saveEdit(event) {
    event.preventDefault()
    if (rangeError) return
    setSaving(true)
    const saved = await updateCatalogItem(table, it, draft)
    setSaving(false)
    if (saved) setEditing(false)
  }

  return <>
  <div className="catalog-line">
    <div className="catalog-name">
      {isProduct
        ? <button className="text-left font-semibold text-rosedeep hover:underline" onClick={() => openProductDetail(it)}>{it.name}</button>
        : <strong className="font-semibold">{it.name}</strong>}
      <div className="mt-1 text-sm text-sagegray">
        {categoryName(it.category_id) || 'ยังไม่จัดหมวด'}
        {!isProduct && it.duration > 0 && <span> · {Math.floor(it.duration / 60) || ''}{it.duration >= 60 && ' ชม. '}{it.duration % 60 > 0 && (it.duration % 60) + ' นาที'}</span>}
      </div>
    </div>
    <div className="catalog-price font-semibold tabular-nums">
      ฿{isVariablePrice ? baht(it.min_price) + '–' + baht(it.max_price) : baht(it.price)}
    </div>
    {isProduct ? <div className="catalog-detail">
      <button onClick={() => openProductDetail(it)} className="font-semibold hover:underline">
        คงเหลือ {it.stock_qty}
        {Number(it.stock_qty) <= Number(it.low_stock_alert) && <span className="ml-1 text-danger">ใกล้หมด</span>}
      </button>
      <div className="flex gap-4 text-sm font-semibold text-rosedeep">
        <button onClick={() => receiveStock(it)}>รับเข้า</button>
        <button onClick={() => adjustStock(it)}>ตัดสต็อก</button>
      </div>
    </div> : <span className={'catalog-detail text-sm ' + (it.is_bookable ? 'text-success' : 'text-sagegray')}>
      {it.is_bookable ? 'จองออนไลน์ได้' : 'ไม่แสดงจอง'}
    </span>}
    <label className="catalog-count flex min-h-11 cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-rose" checked={Boolean(it.counts_toward_points)}
        aria-label={'นับยอดสะสม NTime ' + it.name} onChange={() => toggleCounts(table, it)} />
      NTime
    </label>
    <button className="catalog-status" aria-pressed={Boolean(isActive)}
      aria-label={(isActive ? 'ปิด ' : 'เปิด ') + it.name} onClick={() => toggleActive(table, it)}>
      <span aria-hidden="true" />{isActive ? 'เปิดใช้' : 'ปิดอยู่'}
    </button>
    <div className="catalog-actions">
      <button className="btn-ghost" onClick={() => editing ? setEditing(false) : beginEdit()} disabled={saving}
        aria-expanded={editing} aria-label={'แก้ไข ' + it.name}>{editing ? 'ย่อ' : 'แก้ไข'}</button>
      <button className="catalog-delete" onClick={() => deleteCatalogItem(table, it)} aria-label={'ลบ ' + it.name} title="ลบรายการ">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18M9 6V3h6v3m-10 0 1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>
        </svg>
      </button>
    </div>
  </div>
  {editing && <form onSubmit={saveEdit} className="border-b border-mist bg-porcelain/65 px-3 py-4 sm:px-4">
    <div className={"grid gap-3 sm:grid-cols-2 xl:items-end " + (isVariablePrice ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px]" : isProduct ? "xl:grid-cols-[minmax(180px,1fr)_160px_140px]" : "xl:grid-cols-[minmax(180px,1fr)_160px_140px_120px]")}>
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ชื่อรายการ</span><input className="input" required maxLength={160} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">หมวดหมู่</span><select className="input" value={draft.category_id} onChange={(event) => setDraft({ ...draft, category_id: event.target.value })}><option value="">ยังไม่จัดหมวด</option>{categoriesFor(table === 'services' ? 'service' : 'product').map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      {!isVariablePrice && <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ราคา (บาท)</span><input className="input" required inputMode="decimal" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} /></label>}
      {!isProduct && <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ระยะเวลา</span><select className="input" value={draft.duration} onChange={(event) => setDraft({ ...draft, duration: event.target.value })}>{[15,30,45,60,75,90,105,120,150,180,210,240,300,360,420,480].map((m) => <option key={m} value={m}>{m < 60 ? `${m} นาที` : m % 60 === 0 ? `${m/60} ชั่วโมง` : `${Math.floor(m/60)} ชั่วโมง ${m%60} นาที`}</option>)}</select></label>}
    </div>
    {isVariablePrice && <div className="mt-3">
      <div className="grid grid-cols-2 gap-3">
        {["min_price", "max_price"].map(field => (
          <label key={field} className="min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-sagegray">{field === "min_price" ? "ราคาต่ำสุด" : "ราคาสูงสุด"} (บาท)</span>
            <input className="input" required inputMode="decimal" value={draft[field]}
              aria-invalid={Boolean(rangeError)} aria-describedby={"range-" + it.id}
              onChange={event => setDraft({ ...draft, [field]: event.target.value })} />
          </label>
        ))}
      </div>
      <p id={"range-" + it.id} aria-live="polite" className={"mt-1 text-xs " + (rangeError ? "text-danger" : "text-sagegray")}>
        {rangeError || "POS จะให้พนักงานระบุราคาในช่วงนี้และกรอกรายละเอียดทุกครั้ง"}
      </p>
    </div>}
    <div className="mt-3 flex flex-wrap gap-3">
      <label className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-sm font-medium text-sagegray"><input type="checkbox" className="h-4 w-4 accent-rose" checked={draft.counts_toward_points} onChange={(event) => setDraft({ ...draft, counts_toward_points: event.target.checked })} />นับยอดสะสม NTime</label>
      {!isProduct && <label className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-sm font-medium text-sagegray"><input type="checkbox" className="h-4 w-4 accent-rose" checked={draft.is_bookable} onChange={(event) => setDraft({ ...draft, is_bookable: event.target.checked })} />แสดงในการจองออนไลน์</label>}
    </div>
    <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setEditing(false)} disabled={saving} className="btn-ghost">ยกเลิก</button><button disabled={saving || Boolean(rangeError)} className="btn-rose">{saving ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}</button></div>
  </form>}
  </>
}

function PromotionRow({ promotion, togglePromotion, updatePromotion, deletePromotion }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState({
    name: promotion.name,
    discount_type: promotion.discount_type,
    discount_value: String(promotion.discount_value),
    min_subtotal: String(promotion.min_subtotal ?? 0),
  })
  const label = promotion.discount_type === 'percent'
    ? `ลด ${Number(promotion.discount_value)}%`
    : `ลด ฿${baht(promotion.discount_value)}`

  function beginEdit() {
    setDraft({
      name: promotion.name,
      discount_type: promotion.discount_type,
      discount_value: String(promotion.discount_value),
      min_subtotal: String(promotion.min_subtotal ?? 0),
    })
    setEditing(true)
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    const saved = await updatePromotion(promotion, draft)
    setSaving(false)
    if (saved) setEditing(false)
  }

  return <>
    <div className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 border-b border-mist py-3 text-sm last:border-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><span className={'font-semibold ' + (!promotion.active ? 'text-sagegray line-through' : '')}>{promotion.name}</span><span className="badge-neutral">{label}</span></div>
        <p className="mt-1 text-xs text-sagegray">{Number(promotion.min_subtotal) > 0 ? `ใช้ได้เมื่อยอดตั้งแต่ ฿${baht(promotion.min_subtotal)}` : 'ไม่มีขั้นต่ำ'}</p>
      </div>
      <button type="button" onClick={() => togglePromotion(promotion)} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-sagegray hover:bg-porcelain hover:text-ink">
        {promotion.active ? 'ปิด' : 'เปิด'}
      </button>
      <button type="button" onClick={beginEdit} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-rosedeep hover:bg-rose/10">แก้ไข</button>
      <button type="button" onClick={() => deletePromotion(promotion)} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-danger hover:bg-danger/5">ลบ</button>
    </div>
    {editing && <form onSubmit={save} className="border-b border-mist bg-porcelain/65 p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(180px,1fr)_130px_130px_160px] xl:items-end">
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ชื่อโปรโมชัน</span><input className="input" required maxLength={160} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">รูปแบบส่วนลด</span><select className="input" value={draft.discount_type} onChange={(event) => setDraft({ ...draft, discount_type: event.target.value })}><option value="percent">เปอร์เซ็นต์ (%)</option><option value="fixed">จำนวนเงิน (บาท)</option></select></label>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">{draft.discount_type === 'percent' ? 'ลดกี่ %' : 'ลดกี่บาท'}</span><input className="input" required min="0.01" max={draft.discount_type === 'percent' ? '100' : undefined} inputMode="decimal" value={draft.discount_value} onChange={(event) => setDraft({ ...draft, discount_value: event.target.value })} /></label>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-sagegray">ยอดขั้นต่ำ (บาท)</span><input className="input" min="0" inputMode="decimal" value={draft.min_subtotal} onChange={(event) => setDraft({ ...draft, min_subtotal: event.target.value })} /></label>
      </div>
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setEditing(false)} disabled={saving} className="btn-ghost">ยกเลิก</button><button disabled={saving} className="btn-rose">{saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}</button></div>
    </form>}
  </>
}
