export const hospitalityPalettes = [
["imperial","Imperial Ivory","light","#faf7f0","#fffdf8","#ede3d1","#795722","#382d23","#78664d"],
["platinum","Platinum Pearl","light","#f5f6f8","#ffffff","#e9ebef","#53677e","#222a35","#596579"],
["sapphire","Royal Sapphire","light","#f5f8ff","#ffffff","#dfe8f8","#3459b0","#101d36","#526480"],
["emerald","Emerald Estate","light","#f5f4ef","#ffffff","#e5ece1","#205941","#132d24","#53675c"],
["rose","Rose Quartz","light","#fff7f8","#fffdfd","#f0dde2","#82445a","#492b38","#775767"],
["champagne","Champagne Luxe","light","#fcf8ef","#fffdf9","#efe1c7","#755331","#382d23","#74614d"],
["arctic","Arctic Titanium","light","#f4f8fb","#ffffff","#dee6ed","#48667d","#243747","#5f7180"],
["tuscan","Tuscan Heritage","light","#fbf5ec","#fffdf8","#ead8c2","#7e4935","#443027","#765a4b"],
["obsidian","Obsidian Gold","dark","#0b0b0d","#19191d","#363238","#c9a45c","#f4e8d0","#bdb4a6"],
["midnight","Midnight Sapphire","dark","#080f20","#111d35","#263c60","#89aaff","#e0eaff","#aab9d8"],
["noir","Emerald Noir","dark","#071410","#10251d","#214536","#70cda8","#d6f2e5","#a4c3b3"],
["amethyst","Royal Amethyst","dark","#130d1e","#241831","#47325c","#bea3ef","#ede0ff","#c0afd2"],
["carbon","Carbon Titanium","dark","#0d1014","#1b2027","#343d49","#a7b5c6","#e8edf3","#a5b0bd"],
["burgundy","Burgundy Royale","dark","#190c13","#301622","#613144","#e9a7ba","#f5dfe7","#d3adc0"],
["copper","Copper Eclipse","dark","#150f0c","#291e18","#563c2e","#e9ac7f","#f3dfcd","#c5ae9d"],
["amoled","AMOLED Prestige","dark","#000000","#101010","#262626","#bfc5d2","#f5f5f7","#b6b6bf"]
] as const

export type HospitalityPalette = (typeof hospitalityPalettes)[number][0]
