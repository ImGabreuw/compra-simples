export function productNameKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR")
}

export function productSearchKey(name: string): string {
  return productNameKey(name).normalize("NFD").replace(/\p{M}/gu, "")
}
