// Canlı test: Yurtiçi servisini gerçekten sorgular (yalnızca kendi gönderi kodlarınla kullan).
// Kullanım: npm run test-canli [-- KOD]
import { sorgula } from '../src/firmalar.js';
const kod = process.argv[2];
if (!kod) { console.log('Kullanım: npm run test-canli -- <kendi Yurtiçi gönderi kodun>'); process.exit(1); }
console.log(kod, await sorgula('yurtici', kod));
