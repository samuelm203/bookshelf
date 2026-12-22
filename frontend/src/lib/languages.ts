const names = new Intl.DisplayNames('en', { type: 'language' })

const common = ['de', 'en', 'fr', 'it']

const others = (
  'af ar bg bn bs ca cs cy da el eo es et eu fa fi ga gl he hi hr hu hy id is ja ka ko la lb lt lv mk ms mt nb nl nn no ' +
  'pl pt rm ro ru sk sl sq sr sv sw ta th tr uk ur vi yi zh'
).split(' ')

export const languageName = (code: string) => names.of(code) ?? code

const option = (code: string) => ({ code, name: languageName(code) })

export const commonLanguages = common.map(option)

/** Every other language to choose from, including one a Book already has. */
export function otherLanguages(current: string): { code: string; name: string }[] {
  const codes = !current || common.includes(current) || others.includes(current) ? others : [...others, current]
  return codes.map(option).sort((a, b) => a.name.localeCompare(b.name, 'en'))
}
