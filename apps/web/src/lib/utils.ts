export const initials = (name: string) =>
  name.split(' ').map((part) => part[0]).slice(0, 2).join('')
