export type Defense = 'block' | 'dodge'
export type Grade = 'red' | 'orange' | 'green'
export type DragonMove = 'charged' | 'volley' | 'bite'
export function lightPunchOpensDoor(results: readonly boolean[]) {
  return results.length === 6 && results.filter(Boolean).length >= 3
}

export type ComboKey = 'E' | 'F'

export const DEFENSE_SECONDS = 3
export const JUMP_BEATS = [0.95, 1.22, 0.83, 1.12]
export const JUMP_COMBO: ComboKey[] = ['E', 'E', 'F', 'E']
export const COUNTER_COMBO: ComboKey[] = ['E', 'F', 'E', 'F']
export const COUNTER_BEATS = [1, 1, 1, 1]
export const LIGHT_COMBO: ComboKey[] = ['E', 'E', 'E']
export const LIGHT_BEATS = [0.82, 1.05, 0.72]
export const COMBO_WINDOW = 0.14
export const lightDamage = (hits: number) => [1, 5, 8, 10, 20][hits]

export function cursorAt(time: number, defense: Defense) {
  const cycle = time * (defense === 'block' ? 1.79775 : 1.55) % 2
  return 1 - Math.abs(1 - cycle)
}

export function gradeDefense(cursor: number, defense: Defense): Grade {
  const distance = Math.abs(cursor - 0.5)
  if (distance <= (defense === 'block' ? 0.085 : 0.21)) return 'green'
  return defense === 'block' && distance <= 0.25 ? 'orange' : 'red'
}

export function defenseOutcome(grade: Grade, defense: Defense | undefined, shields: number) {
  const damage = grade === 'green' ? 0 : grade === 'orange' ? 7 : 15
  if (defense !== 'block') return { damage, shields }
  return { damage, shields: grade === 'green' ? Math.min(3, shields + 1) : grade === 'red' ? 0 : shields }
}
