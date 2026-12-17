export const placements:[string,number,number,number][]=[
  ['Patrol',-3.1,-6,.18],['Sedan',3.36,-13,3],['Ambulance',-3,-21,.08],
  ['Sedan',2.7,-32,2.95],['Patrol',2.9,12,3.26],['Sedan',-3,21,-.19],
  ['Ambulance',14,3,1.56],['Sedan',-16,-2,1.35],['Sedan',30,-3,-1.6],
  ['Patrol',-32,3,1.9],['Sedan',-3,36,3.15],
  ['Barrier',1.9,-18,.15],['Barrier',-2.9,14,0],['Barrier',-10,3,1.57],
  ['Barrier',29,1,1.57],['Barrier',15,17,0],['Barrier',18,17,0],
  ['Bench',11,10,0],['Bench',16,10,0],['Tree',14,13,0],['Tree',9,17,0],
  ['Tree',19,19,0],['Tree',5.5,-17,0],['Tree',-5.5,-31,0],['Tree',5.5,23,0],
  ['Tree',-5.4,10,0],['Tree',-5.4,-12,0],['Tree',28,5.3,0],
  ['Crate',-5,-18,0],['Crate',-5,-16.8,.2],['Crate',19,8,.6],
  ['Signal',-5.3,-5.6,1.57],['Signal',5.4,5.3,-1.57],['Stop',5.24,-5.5,-.25],
  ['Rubbish',5.6,-9,0],['Rubbish',-5.6,15,1],['Rubbish',-13,-6,0],
  ['Rubbish',14,-6,0],['Rubbish',-5.6,-34,0],['Rubbish',6,33,0]
]
for(const side of [-1,1]){
  for(const v of [-39,-25,-10,9,24,39]){
    placements.push(['Lamp',side*5.65,v,-side*1.57],['Lamp',v,side*5.65,side>0?Math.PI:0])
    placements.push(['Cone',side*3.97,v+1,0])
  }
  for(let i=0;i<20;i++){
    const v=(i*31.49%83)-41,f=side*(3.4+Math.sin(i*34)*1.7)
    placements.push(['Debris',v,f,i],['Debris',f,v,i])
  }
}
export const sizes:Record<string,number[]>={
  Sedan:[1.9,4.5,1.4],Patrol:[1.9,4.5,1.5],Ambulance:[2.2,5.6,2.7],
  Barrier:[2.4,.54,1],Crate:[.9,.9,1],Tree:[.4,.4,6],Bench:[1.9,.59,1],Rubbish:[1,.72,1.2]
}
