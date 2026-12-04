import { useEffect, useState } from 'react'

/** CSS media query natijasini React holatiga bog'laydi. */
export default function useMediaQuery(query) {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = e => setMatches(e.matches)
    setMatches(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

/** Butun sayt uchun yagona ekran chegaralari. */
export function useBreakpoints() {
  const isMobile = useMediaQuery('(max-width: 767px)')
  const isNarrow = useMediaQuery('(max-width: 1199px)')
  return { isMobile, isTablet: isNarrow && !isMobile, isDesktop: !isNarrow }
}
