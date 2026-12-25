// ── Joylashuv hisobi ─────────────────────────────────────────────
//
// Sof hisob: shaxslar ro'yxatidan tugun va bog'lanishlarning
// koordinatalarini chiqaradi. Hech narsa chizmaydi va React'ga
// bog'liq emas — shuning uchun alohida sinab ko'rish mumkin.
import dagre from 'dagre'
import { PW, PH, CW, RANK_SEP, NODE_SEP, CC_GAP } from './treeConstants'
import { computeGenerations as avlodlar } from '../../../utils/familyStats'

// ── Focus mode: N avlod filtr ─────────────────────────────────
export function focusFilter(persons, focusId, generations = 3) {
  if (!focusId) return persons
  const pm = {}
  persons.forEach(p => { pm[p.id] = p })

  const included = new Set()
  included.add(focusId)

  // Ancestors
  function addAncestors(id, depth) {
    if (depth <= 0) return
    const p = pm[id]
    if (!p) return
    if (p.father_id) { included.add(p.father_id); addAncestors(p.father_id, depth - 1) }
    if (p.mother_id) { included.add(p.mother_id); addAncestors(p.mother_id, depth - 1) }
  }
  // Descendants
  function addDescendants(id, depth) {
    if (depth <= 0) return
    const kids = persons.filter(p => p.father_id === id || p.mother_id === id)
    kids.forEach(k => { included.add(k.id); addDescendants(k.id, depth - 1) })
  }
  // Spouses of included
  function addSpouses() {
    persons.forEach(p => {
      if (included.has(p.id)) {
        ;(p.families || []).forEach(f => { if (f.partner_id) included.add(f.partner_id) })
      }
    })
  }

  addAncestors(focusId, generations)
  addDescendants(focusId, generations)
  addSpouses()

  return persons.filter(p => included.has(p.id))
}

// ── Avlodlar ──────────────────────────────────────────────────
/**
 * Statistika va PDF bilan bir xil hisob, faqat 0 dan sanaydi.
 * Fokus rejimida ota-ona ro'yxatda bo'lmasligi mumkin: u holda shaxs
 * ko'rinib turgan qismning boshi hisoblanadi.
 */
export function computeGenerations(persons) {
  const ids = new Set(persons.map(p => p.id))
  const gen = avlodlar(persons.map(p => ({
    ...p,
    father_id: ids.has(p.father_id) ? p.father_id : null,
    mother_id: ids.has(p.mother_id) ? p.mother_id : null,
  })))
  return Object.fromEntries(persons.map(p => [p.id, (gen[p.id] || 1) - 1]))
}

/**
 * Har bir shaxsning juftlari: nikoh yozuvi ham, umumiy farzand ham
 * hisobga olinadi. Farzandsiz juft ham juft — ilgari faqat farzandlilar
 * yonma-yon turar, yangi kelin esa avlodining oxiriga tushib qolardi.
 */
export function partnersOf(persons) {
  const out = new Map(persons.map(p => [p.id, new Set()]))
  const link = (a, b) => {
    if (a === b || !out.has(a) || !out.has(b)) return
    out.get(a).add(b)
    out.get(b).add(a)
  }
  persons.forEach(p => {
    ;(p.families || []).forEach(f => link(p.id, f.partner_id))
    if (p.father_id && p.mother_id) link(p.father_id, p.mother_id)
  })
  return out
}

// ── Build layout ───────────────────────────────────────────────
// Har bir avlod qatorini x=0 markazga joylashtirish
export function centerRows(nodes) {
  // 1. personNode'larni _gen bo'yicha guruhlash
  const groups = new Map()
  nodes.forEach(nd => {
    if (nd.type !== 'personNode') return
    const gen = nd.data._gen ?? 0
    if (!groups.has(gen)) groups.set(gen, [])
    groups.get(gen).push(nd)
  })

  // 2. Har qatorni markazlashtirish
  groups.forEach(group => {
    const xs = group.map(nd => nd.position.x + PW / 2)
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2
    group.forEach(nd => { nd.position = { ...nd.position, x: nd.position.x - mid } })
  })

  // 3. coupleNode'larni ota-ona o'rtasiga joylashtirish
  const posById = {}
  nodes.forEach(nd => { posById[nd.id] = nd.position })
  nodes.forEach(nd => {
    if (nd.type !== 'coupleNode') return
    const { fatherId, motherId } = nd.data
    const fp = fatherId ? posById[`p-${fatherId}`] : null
    const mp = motherId ? posById[`p-${motherId}`] : null
    if (!fp && !mp) return
    const fx = fp ? fp.x + PW / 2 : null
    const mx = mp ? mp.x + PW / 2 : null
    const cx = (fx != null && mx != null ? (fx + mx) / 2 : (fx ?? mx)) - CW / 2
    nd.position = { ...nd.position, x: cx }
  })

  // 4. genLabel'larni eng chap personNode ga nisbatan joylashtirish
  const minX = Math.min(...nodes.filter(nd => nd.type === 'personNode').map(nd => nd.position.x))
  nodes.forEach(nd => {
    if (nd.type === 'genLabel') nd.position = { ...nd.position, x: minX - 128 }
  })

  return nodes
}

export function buildLayout(persons, collapsed, toggleFn, dimDeceased, onPersonClick, focusedId, onFocusClick) {
  if (!persons.length) return { nodes: [], edges: [] }

  const pm = {}
  persons.forEach(p => { pm[p.id] = p })

  const coupleMap   = new Map()
  const coupleInfo  = {}
  const childCouple = {}

  persons.forEach(p => {
    const fid = p.father_id, mid = p.mother_id
    if (!fid && !mid) return
    const key = fid && mid
      ? `${Math.min(fid, mid)}-${Math.max(fid, mid)}`
      : fid ? `f${fid}` : `m${mid}`
    if (!coupleMap.has(key)) {
      const cid = `cc-${key}`
      coupleMap.set(key, cid)
      coupleInfo[cid] = { fatherId: fid || null, motherId: mid || null }
    }
    childCouple[p.id] = coupleMap.get(key)
  })

  const coupleChildren = {}
  persons.forEach(p => {
    const cid = childCouple[p.id]
    if (cid) { coupleChildren[cid] = coupleChildren[cid] || []; coupleChildren[cid].push(p.id) }
  })

  const personCouples = {}
  Object.entries(coupleInfo).forEach(([cid, { fatherId, motherId }]) => {
    if (fatherId) { personCouples[fatherId] = personCouples[fatherId] || []; personCouples[fatherId].push(cid) }
    if (motherId) { personCouples[motherId] = personCouples[motherId] || []; personCouples[motherId].push(cid) }
  })

  function hidePersonDeep(pid, hp, hc) {
    if (hp.has(pid)) return
    hp.add(pid)
    const p = pm[pid]
    // Ko'p oila: har bir partner ham yashiriladi
    ;(p?.families || []).forEach(f => {
      if (f.partner_id && pm[f.partner_id] && !hp.has(f.partner_id))
        hidePersonDeep(f.partner_id, hp, hc)
    })
    ;(personCouples[pid] || []).forEach(ccid => {
      if (hc.has(ccid)) return
      hc.add(ccid)
      const { fatherId, motherId } = coupleInfo[ccid]
      const spouseId = fatherId === pid ? motherId : fatherId
      if (spouseId && !hp.has(spouseId)) hidePersonDeep(spouseId, hp, hc)
      ;(coupleChildren[ccid] || []).forEach(cid2 => hidePersonDeep(cid2, hp, hc))
    })
  }

  function getDescendants(startCid) {
    const hp = new Set(), hc = new Set()
    ;(coupleChildren[startCid] || []).forEach(pid => hidePersonDeep(pid, hp, hc))
    return { hp, hc }
  }

  const hiddenP = new Set(), hiddenC = new Set()
  collapsed.forEach(cid => {
    const { hp, hc } = getDescendants(cid)
    hp.forEach(id => hiddenP.add(id))
    hc.forEach(id => hiddenC.add(id))
  })

  const g = new dagre.graphlib.Graph({ multigraph: false })
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', ranksep: RANK_SEP, nodesep: NODE_SEP, marginx: 100, marginy: 60 })

  persons.forEach(p => {
    if (!hiddenP.has(p.id)) g.setNode(`p-${p.id}`, { width: PW, height: PH })
  })

  const addCC = (cid) => {
    if (g.hasNode(cid)) return
    const { fatherId, motherId } = coupleInfo[cid] || {}
    const fOk = !fatherId || !hiddenP.has(fatherId)
    const mOk = !motherId || !hiddenP.has(motherId)
    if ((fOk || mOk) && !hiddenC.has(cid)) g.setNode(cid, { width: CW, height: CW })
  }

  Object.keys(coupleInfo).forEach(addCC)
  collapsed.forEach(addCC)

  Object.entries(coupleInfo).forEach(([cid, { fatherId, motherId }]) => {
    if (!g.hasNode(cid)) return
    if (fatherId && g.hasNode(`p-${fatherId}`)) g.setEdge(`p-${fatherId}`, cid)
    if (motherId && g.hasNode(`p-${motherId}`)) g.setEdge(`p-${motherId}`, cid)
  })

  // Detect and remove orphaned CCs: CCs where neither parent node is in the graph.
  // This happens in focus mode when a spouse's parents are outside the filtered set.
  // Remove them from dagre entirely so they don't distort the layout.
  const orphanedCC = new Set()
  Object.entries(coupleInfo).forEach(([cid, { fatherId, motherId }]) => {
    if (!g.hasNode(cid)) return
    const fIn = fatherId && g.hasNode(`p-${fatherId}`)
    const mIn = motherId && g.hasNode(`p-${motherId}`)
    if (!fIn && !mIn) { orphanedCC.add(cid); g.removeNode(cid) }
  })

  // Helper: is this person effectively a root (no in-graph parents)?
  function isEffectiveRoot(pid) {
    const p = pm[pid]
    if (!p || (!p.father_id && !p.mother_id)) return true
    const pcc = childCouple[pid]
    return pcc ? orphanedCC.has(pcc) : true
  }

  const marriedInOf  = {}
  const marriedInSet = new Set()

  Object.entries(coupleInfo).forEach(([, { fatherId, motherId }]) => {
    if (!fatherId || !motherId) return
    const f = pm[fatherId], m = pm[motherId]
    if (!f || !m) return
    if (!g.hasNode(`p-${fatherId}`) || !g.hasNode(`p-${motherId}`)) return
    if (isEffectiveRoot(motherId)) {
      const fParentCC = childCouple[fatherId]
      if (fParentCC && g.hasNode(fParentCC) && !orphanedCC.has(fParentCC)) {
        marriedInOf[fatherId] = { spouseId: motherId, parentCC: fParentCC }
        marriedInSet.add(motherId)
      }
    }
    if (isEffectiveRoot(fatherId)) {
      const mParentCC = childCouple[motherId]
      if (mParentCC && g.hasNode(mParentCC) && !orphanedCC.has(mParentCC)) {
        marriedInOf[motherId] = { spouseId: fatherId, parentCC: mParentCC }
        marriedInSet.add(fatherId)
      }
    }
  })

  // Farzandsiz juftlar: families ma'lumotidan foydalanib, turmush o'rtog'ini
  // sherigining avlodiga joylashtirish (coupleInfo da yo'q holat)
  persons.forEach(p => {
    if (hiddenP.has(p.id) || marriedInSet.has(p.id)) return
    if (!isEffectiveRoot(p.id)) return  // o'z ota-onasi bor — odatiy tartib
    ;(p.families || []).forEach(f => {
      const partnerId = f.partner_id
      if (!partnerId || !pm[partnerId] || hiddenP.has(partnerId)) return
      if (marriedInSet.has(p.id)) return
      if (!isEffectiveRoot(partnerId)) {
        // Sherigining ota-ona juft-markazi
        const partnerParentCC = childCouple[partnerId]
        if (partnerParentCC && g.hasNode(partnerParentCC) && !orphanedCC.has(partnerParentCC)) {
          marriedInOf[partnerId] = marriedInOf[partnerId] || { spouseId: p.id, parentCC: partnerParentCC }
          marriedInSet.add(p.id)
        }
      }
    })
  })

  persons.forEach(p => {
    if (hiddenP.has(p.id)) return
    if (marriedInSet.has(p.id)) return
    const cid = childCouple[p.id]
    if (!cid || !g.hasNode(cid) || !g.hasNode(`p-${p.id}`)) return
    if (orphanedCC.has(cid)) return // skip — parent CC has no in-graph parents
    g.setEdge(cid, `p-${p.id}`)
    const si = marriedInOf[p.id]
    if (si && !hiddenP.has(si.spouseId) && g.hasNode(`p-${si.spouseId}`))
      g.setEdge(si.parentCC, `p-${si.spouseId}`, { weight: 5, minlen: 1 })
  })

  dagre.layout(g)

  // Dagre qatorni bog'lanishlarga qarab tanlaydi: ikkinchi nikohdagi juft
  // birinchi avlodga chiqib ketardi. Qatorni avlod raqami belgilaydi.
  const generations = computeGenerations(persons)
  const partners = partnersOf(persons)
  const genRows = [...new Set(persons.filter(p => g.hasNode(`p-${p.id}`)).map(p => generations[p.id]))]
    .sort((a, b) => a - b)
  persons.forEach(p => {
    if (!g.hasNode(`p-${p.id}`)) return
    g.node(`p-${p.id}`).y = 60 + PH / 2 + genRows.indexOf(generations[p.id]) * (PH + CW + RANK_SEP * 2)
  })

  // Farzandsiz juftlar: families asosida vizual couple center hisoblash
  const childlessCouples = []
  const _seenFC = new Set()
  persons.forEach(p => {
    ;(p.families || []).forEach(f => {
      const partnerId = f.partner_id
      if (!partnerId || !pm[partnerId] || hiddenP.has(p.id) || hiddenP.has(partnerId)) return
      const fatherId = p.gender === 'male' ? p.id : partnerId
      const motherId = p.gender === 'male' ? partnerId : p.id
      const fcKey = `${Math.min(fatherId, motherId)}-${Math.max(fatherId, motherId)}`
      if (_seenFC.has(fcKey)) return
      _seenFC.add(fcKey)
      const ccId = `cc-${fcKey}`
      if (coupleInfo[ccId]) return  // farzandlari bor, allaqachon boshqarilgan
      if (!g.hasNode(`p-${fatherId}`) || !g.hasNode(`p-${motherId}`)) return
      const fN = g.node(`p-${fatherId}`), mN = g.node(`p-${motherId}`)
      if (!fN || !mN) return
      childlessCouples.push({ cid: ccId, fatherId, motherId })
    })
  })

  // Force each couple pair to the same Y level.
  // Dagre can place a "married-in" spouse at a higher rank than their partner
  // (especially in focus mode). Snapping both to max(Y) fixes the misalignment
  // before yGroups processes them.
  // Farzandsiz juft ham bir qatorga tushadi — faqat pastga suriladigan
  // tomonning o'z farzandlari bo'lmasa, aks holda ota farzandi qatoriga tushardi.
  const hasKids = id => persons.some(p => p.father_id === id || p.mother_id === id)
  ;[...Object.values(coupleInfo), ...childlessCouples].forEach(({ cid, fatherId, motherId }) => {
    if (!fatherId || !motherId) return
    if (!g.hasNode(`p-${fatherId}`) || !g.hasNode(`p-${motherId}`)) return
    if (cid) {
      const upper = g.node(`p-${fatherId}`).y < g.node(`p-${motherId}`).y ? fatherId : motherId
      if (hasKids(upper)) return
    }
    const fNode = g.node(`p-${fatherId}`)
    const mNode = g.node(`p-${motherId}`)
    const targetY = Math.max(fNode.y, mNode.y)
    fNode.y = targetY
    mNode.y = targetY
  })

  // ── Toza X layout: yuqoridan pastga, oila tartibida, er-xotin yonma-yon ────────
  // Dagre faqat Y (avlod daraja) uchun ishlatiladi. X dan qayta hisoblanadi.
  const personMap = new Map(persons.map(p => [p.id, p]))

  const rowMap = new Map()
  persons.forEach(p => {
    if (hiddenP.has(p.id) || !g.hasNode(`p-${p.id}`)) return
    const yn = Math.round(g.node(`p-${p.id}`).y)
    if (!rowMap.has(yn)) rowMap.set(yn, [])
    rowMap.get(yn).push(p.id)
  })

  const sortedYs = [...rowMap.keys()].sort((a, b) => a - b)
  const ccXLive = new Map()
  Object.keys(coupleInfo).forEach(cid => {
    if (g.hasNode(cid)) ccXLive.set(cid, g.node(cid).x)
  })

  sortedYs.forEach(yn => {
    const pids = rowMap.get(yn)
    const pidsSet = new Set(pids)

    // Oila guruhlarini to'plash
    const famMap = new Map()
    const noParent = []
    pids.forEach(pid => {
      const ccid = childCouple[pid]
      if (ccid && !orphanedCC.has(ccid) && g.hasNode(ccid)) {
        if (!famMap.has(ccid)) famMap.set(ccid, [])
        famMap.get(ccid).push(pid)
      } else {
        noParent.push(pid)
      }
    })

    // Oilalarni CC.x tartibida saralash (CC.x yangilash uchun kerak)
    const sortedFams = [...famMap.entries()].sort(([a], [b]) => (ccXLive.get(a) ?? 0) - (ccXLive.get(b) ?? 0))

    // Bir xil ota yoki ona bo'lgan CC larni klasterga birlashtirish.
    // Har bir klaster ichida farzandlar child_number → tug'ilgan sana bo'yicha tartiblanadi.
    const ccidsInRow = [...famMap.keys()]
    const clusterMap = new Map()
    const clusterList = []
    ccidsInRow.forEach(ccid => {
      if (clusterMap.has(ccid)) return
      const clCC = new Set([ccid])
      let changed = true
      while (changed) {
        changed = false
        ccidsInRow.forEach(other => {
          if (clCC.has(other)) return
          const { fatherId: fo, motherId: mo } = coupleInfo[other] || {}
          for (const c of clCC) {
            const { fatherId: fc, motherId: mc } = coupleInfo[c] || {}
            if ((fc && fc === fo) || (mc && mc === mo)) { clCC.add(other); changed = true; break }
          }
        })
      }
      const idx = clusterList.length
      clCC.forEach(c => clusterMap.set(c, idx))
      const kids = [...clCC].flatMap(c => famMap.get(c) || [])
      kids.sort((a, b) => {
        const pa = personMap.get(a), pb = personMap.get(b)
        const na = pa?.child_number ?? null, nb = pb?.child_number ?? null
        if (na != null && nb != null) return na - nb
        if (na != null) return -1
        if (nb != null) return 1
        const da = pa?.birth_date ? new Date(pa.birth_date).getTime() : Infinity
        const db = pb?.birth_date ? new Date(pb.birth_date).getTime() : Infinity
        return da - db
      })
      const minX = Math.min(...[...clCC].map(c => ccXLive.get(c) ?? 0))
      clusterList.push({ minX, kids })
    })
    clusterList.sort((a, b) => a.minX - b.minX)

    // Tartibli ro'yxat:
    // 1. Avval oila farzandlari child_number tartibida, har biridan keyin juftini qo'shish
    // 2. Qolgan joylashtirilmaganlar (married-in, noParent) oxirida
    const placed = new Set()
    const ordered = []
    const placeWithSpouse = (pid, allowBioSpouse = false) => {
      if (placed.has(pid)) return
      placed.add(pid)
      const near = [...partners.get(pid)].filter(sid => {
        if (placed.has(sid) || !pidsSet.has(sid)) return false
        // Agar juft boshqa oilaning biologik farzandi bo'lsa (o'z CC si bor), uni hozir qo'shmaymiz —
        // u o'z klasterida joylashtiriladi. Faqat "married-in" (noParent) juftlarni darhol qo'shamiz.
        const spCC = childCouple[sid]
        return allowBioSpouse || !spCC || orphanedCC.has(spCC) || !g.hasNode(spCC)
      })
      near.forEach(sid => placed.add(sid))
      // Er chapda, xotin o'ngda; ikki nikohda shaxs juftlarining o'rtasida
      if (near.length === 1) {
        ordered.push(...(personMap.get(pid)?.gender === 'female' ? [near[0], pid] : [pid, near[0]]))
      } else ordered.push(...near.slice(1, 2), pid, ...near.slice(0, 1), ...near.slice(2))
    }
    // Birinchi: oila farzandlari (cluster tartibida), married-in juftlar darhol qo'shiladi
    clusterList.forEach(({ kids }) => kids.forEach(pid => placeWithSpouse(pid, false)))
    // Ikkinchi: qolgan hammasi (noParent, orphaned va boshqalar).
    // Bu yerda allowBioSpouse=true: agar bio-farzand juft hali joylashtirilmagan bo'lsa, yoniga qo'yiladi.
    pids.forEach(pid => placeWithSpouse(pid, true))

    if (!ordered.length) return

    // startX: birinchi oilaning CC.x ga nisbatan anchor
    let startX = 0
    if (sortedFams.length > 0) {
      const [firstCCid, firstFamKids] = sortedFams[0]
      const firstCCx = ccXLive.get(firstCCid) ?? 0
      // firstKids[0] famMap insertion orderida bo'lishi mumkin (child_number tartibida emas).
      // ordered listi child_number bo'yicha tartiblanadi, shuning uchun set membership ishlatamiz.
      const firstCCkidSet = new Set(famMap.get(firstCCid) || [])
      const firstKidIdx = ordered.findIndex(pid => firstCCkidSet.has(pid))
      if (firstKidIdx >= 0) {
        const nKids = firstFamKids.length
        const groupLeft = firstCCx - (nKids * PW + (nKids - 1) * NODE_SEP) / 2
        startX = groupLeft - firstKidIdx * (PW + NODE_SEP)
      }
    } else {
      startX = g.node(`p-${ordered[0]}`).x
    }

    // X pozitsiyalarini belgilash
    ordered.forEach((pid, i) => { g.node(`p-${pid}`).x = startX + i * (PW + NODE_SEP) })

    // Er chap / xotin o'ng
    Object.entries(coupleInfo).forEach(([, { fatherId, motherId }]) => {
      if (!fatherId || !motherId) return
      if (!pidsSet.has(fatherId) || !pidsSet.has(motherId)) return
      if (!g.hasNode(`p-${fatherId}`) || !g.hasNode(`p-${motherId}`)) return
      // Ko'p nikohli odam ataylab juftlari orasida turibdi
      if (partners.get(fatherId).size > 1 || partners.get(motherId).size > 1) return
      const fn = g.node(`p-${fatherId}`), mn = g.node(`p-${motherId}`)
      if (fn.x > mn.x) { const t = fn.x; fn.x = mn.x; mn.x = t }
    })

    // Ota-ona CC.x ni farzandlar markaziga snap qilish
    sortedFams.forEach(([ccid, kids]) => {
      if (!g.hasNode(ccid)) return
      const xs = kids.filter(p => g.hasNode(`p-${p}`)).map(p => g.node(`p-${p}`).x)
      if (!xs.length) return
      const cx = (Math.min(...xs) + Math.max(...xs) + PW) / 2
      g.node(ccid).x = cx; ccXLive.set(ccid, cx)
    })

    // Juft CC.x ni er-xotin o'rtasiga snap qilish (keyingi avlod uchun)
    Object.entries(coupleInfo).forEach(([ccid, { fatherId, motherId }]) => {
      if (!g.hasNode(ccid) || orphanedCC.has(ccid)) return
      if (!pidsSet.has(fatherId) || !pidsSet.has(motherId)) return
      if (!g.hasNode(`p-${fatherId}`) || !g.hasNode(`p-${motherId}`)) return
      const cx = (g.node(`p-${fatherId}`).x + g.node(`p-${motherId}`).x) / 2
      g.node(ccid).x = cx; ccXLive.set(ccid, cx)
    })

    // Yagona ota-ona CC.x ni yangilash (faqat bittasi shu qatorda, ikkinchisi yo'q).
    // Masalan: faqat otasi bor (onasi yo'q) yoki faqat onasi bor CC lar.
    // Yuqoridagi "juft CC" loop bu holni qoplamaydi (ikkalasi ham pidsSet da bo'lishi kerak deydi).
    Object.entries(coupleInfo).forEach(([ccid, { fatherId, motherId }]) => {
      if (!g.hasNode(ccid) || orphanedCC.has(ccid)) return
      const fInRow = fatherId && pidsSet.has(fatherId) && g.hasNode(`p-${fatherId}`)
      const mInRow = motherId && pidsSet.has(motherId) && g.hasNode(`p-${motherId}`)
      if (fInRow && mInRow) return  // yuqorida allaqachon ishlov berildi
      if (!fInRow && !mInRow) return // ikkalasi ham shu qatorda emas
      const cx = fInRow ? g.node(`p-${fatherId}`).x : g.node(`p-${motherId}`).x
      g.node(ccid).x = cx; ccXLive.set(ccid, cx)
    })
  })

  // Qadam 4: Qolgan ustma-ust chiqishlarni bartaraf etish
  const overlapRows = new Map()
  persons.forEach(p => {
    if (hiddenP.has(p.id) || !g.hasNode(`p-${p.id}`)) return
    const yn = Math.round(g.node(`p-${p.id}`).y)
    if (!overlapRows.has(yn)) overlapRows.set(yn, [])
    overlapRows.get(yn).push(p.id)
  })
  overlapRows.forEach(pids => {
    if (pids.length < 2) return
    pids.sort((a, b) => g.node(`p-${a}`).x - g.node(`p-${b}`).x)
    for (let i = 1; i < pids.length; i++) {
      const prev = g.node(`p-${pids[i - 1]}`), curr = g.node(`p-${pids[i]}`)
      if (curr.x < prev.x + PW + NODE_SEP) {
        const delta = prev.x + PW + NODE_SEP - curr.x
        for (let j = i; j < pids.length; j++) g.node(`p-${pids[j]}`).x += delta
      }
    }
  })

  // Qadam 5: CC ni yakuniy snap (X = ota-ona o'rtasi, Y = ota-ona ostida)
  Object.entries(coupleInfo).forEach(([cid, { fatherId, motherId }]) => {
    if (!g.hasNode(cid)) return
    const cc    = g.node(cid)
    const fNode = fatherId && g.hasNode(`p-${fatherId}`) ? g.node(`p-${fatherId}`) : null
    const mNode = motherId && g.hasNode(`p-${motherId}`) ? g.node(`p-${motherId}`) : null
    if (!fNode && !mNode) return
    cc.x = fNode && mNode ? (fNode.x + mNode.x) / 2 : (fNode || mNode).x
    cc.y = Math.max(fNode ? fNode.y + PH / 2 : 0, mNode ? mNode.y + PH / 2 : 0) + CC_GAP + CW / 2
  })

  const genYMap = {}
  persons.forEach(p => {
    if (hiddenP.has(p.id) || !g.hasNode(`p-${p.id}`)) return
    const n = g.node(`p-${p.id}`)
    const gen = generations[p.id] ?? 0
    if (genYMap[gen] === undefined || n.y < genYMap[gen]) genYMap[gen] = n.y
  })

  const nodes = []

  persons.forEach(p => {
    if (hiddenP.has(p.id) || !g.hasNode(`p-${p.id}`)) return
    const n = g.node(`p-${p.id}`)
    nodes.push({
      id: `p-${p.id}`, type: 'personNode',
      data: { ...p, _gen: generations[p.id] ?? 0, dimDeceased, onPersonClick, onFocusClick, isFocused: focusedId === p.id },
      position: { x: n.x - PW / 2, y: n.y - PH / 2 },
    })
  })

  Object.entries(coupleInfo).forEach(([cid, info]) => {
    if (hiddenC.has(cid) || !g.hasNode(cid) || orphanedCC.has(cid)) return
    const n = g.node(cid)
    nodes.push({
      id: cid, type: 'coupleNode',
      data: {
        ...info,
        collapsed: collapsed.has(cid),
        childCount: (coupleChildren[cid] || []).length,
        onToggle: toggleFn,
      },
      position: { x: n.x - CW / 2, y: n.y - CW / 2 },
    })
  })

  // Gen labels
  let minX = Infinity
  nodes.forEach(nd => {
    if (nd.type === 'personNode' && nd.position.x < minX) minX = nd.position.x
  })
  Object.entries(genYMap).forEach(([gen, y]) => {
    nodes.push({
      id: `gen-${gen}`, type: 'genLabel',
      data: { label: `${parseInt(gen) + 1}-avlod` },
      position: { x: minX - 128, y: y - PH / 2 + PH / 2 - 13 },
      draggable: false, selectable: false, zIndex: 10,
    })
  })

  const edges = []

  // Farzandsiz juft chiziqlari (coupleEdge o'zi ⚭ belgisini chizadi, alohida node shart emas)
  childlessCouples.forEach(({ cid, fatherId, motherId }) => {
    const fN = g.node(`p-${fatherId}`), mN = g.node(`p-${motherId}`)
    if (!fN || !mN) return
    const cy = (fN.y + mN.y) / 2
    const [leftId, rightId] = fN.x <= mN.x ? [fatherId, motherId] : [motherId, fatherId]
    edges.push({
      id: `e-couple-${cid}`,
      source: `p-${leftId}`, sourceHandle: 'right',
      target: `p-${rightId}`, targetHandle: 'left',
      type: 'coupleEdge', data: { ccTopY: cy - CW / 2, childless: true }, zIndex: -1,
    })
  })

  const drawnCouple = new Set()
  Object.entries(coupleInfo).forEach(([cid, { fatherId, motherId }]) => {
    if (!g.hasNode(cid)) return
    const fVisible = fatherId && g.hasNode(`p-${fatherId}`)
    const mVisible = motherId && g.hasNode(`p-${motherId}`)
    const cc       = g.node(cid)
    const ccTopY   = cc.y - CW / 2

    if (fVisible && mVisible) {
      const key = `${Math.min(fatherId, motherId)}-${Math.max(fatherId, motherId)}`
      if (!drawnCouple.has(key)) {
        drawnCouple.add(key)
        // Always draw edge left→right based on actual X positions to avoid
        // the line crossing behind both cards when yGroups places mother on the left.
        const fX = g.node(`p-${fatherId}`).x
        const mX = g.node(`p-${motherId}`).x
        const [leftId, rightId] = fX <= mX ? [fatherId, motherId] : [motherId, fatherId]
        edges.push({
          id: `e-couple-${cid}`,
          source: `p-${leftId}`, sourceHandle: 'right',
          target: `p-${rightId}`, targetHandle: 'left',
          type: 'coupleEdge', data: { ccTopY }, zIndex: -1,
        })
      }
    } else if (fVisible) {
      edges.push({ id: `e-single-${cid}`, source: `p-${fatherId}`, target: cid,
        type: 'stemEdge', data: { color: '#818cf8' } })
    } else if (mVisible) {
      edges.push({ id: `e-single-${cid}`, source: `p-${motherId}`, target: cid,
        type: 'stemEdge', data: { color: '#f472b6' } })
    }
  })

  persons.forEach(p => {
    if (hiddenP.has(p.id)) return
    const cid = childCouple[p.id]
    if (!cid || !g.hasNode(cid) || !g.hasNode(`p-${p.id}`) || orphanedCC.has(cid)) return
    const clr = p.gender === 'male' ? '#6366f1' : '#ec4899'
    edges.push({
      id: `e-c-${p.id}`, source: cid, target: `p-${p.id}`,
      type: 'childEdge', data: { color: clr },
    })
  })

  return { nodes, edges }
}
