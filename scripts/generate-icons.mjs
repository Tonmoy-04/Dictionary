import sharp from 'sharp'

const navy = '#0f2747'
const teal = '#1f8a91'
const gold = '#d4b46f'

function iconSvg(maskable) {
  const safeRadius = maskable ? 112 : 96
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="${safeRadius}" fill="${navy}"/><rect x="126" y="112" width="260" height="288" rx="18" fill="#fff"/><path d="M256 112v288M146 112h220" fill="none" stroke="${gold}" stroke-width="18"/><path d="M180 205h46M180 252h46M286 205h46M286 252h46M180 299h46M286 299h46" stroke="${teal}" stroke-width="16" stroke-linecap="round"/><circle cx="256" cy="112" r="26" fill="${gold}"/></svg>`
}

await sharp(Buffer.from(iconSvg(false))).resize(192, 192).png().toFile('public/icons/icon-192.png')
await sharp(Buffer.from(iconSvg(false))).resize(512, 512).png().toFile('public/icons/icon-512.png')
await sharp(Buffer.from(iconSvg(true))).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png')
