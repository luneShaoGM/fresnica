export function tokenAvatarSize(small: boolean, size?: number) {
  return size ?? (small ? 16 : 40);
}
