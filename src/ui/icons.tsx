const P: Record<string, string> = {
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11',
  today: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4M9.5 15l2 2 3.5-4',
  table: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  drill: 'M4 19.5l1-4L16.5 4l3 3L8 18.5zM14 6.5l3 3M12.5 19.5h7',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4M15 7h0M9 17h0',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3',
  close: 'M6 6l12 12M18 6 6 18',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
}
export const Icon = ({ name, size = 24 }: { name: string; size?: number }) => (
  <svg class="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={P[name]} /></svg>
)
/** 掌握度圖示：空圈、四分之一、一半以上、全滿加勾。不靠顏色也分得出來。 */
export const LevelMark = ({ level }: { level: number }) => (
  <svg class="mark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <circle cx="8" cy="8" r="6.2" fill={level === 3 ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.6" />
    {level === 1 && <path d="M8 8V3.4A4.6 4.6 0 0 1 12.6 8z" fill="currentColor" />}
    {level === 2 && <path d="M8 3.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" />}
    {level === 3 && <path d="M5 8.3l2.1 2.1L11 6" fill="none" stroke="var(--on-mark)" stroke-width="1.7" />}
  </svg>
)
