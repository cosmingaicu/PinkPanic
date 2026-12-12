// Sculpt the face as a continuous surface. Local +Z points toward the audience.
export function faceMesh(){
 const vertices=[],indices=[],n=112,rows=96;
 function point(a,y){
  const u=Math.sin(a),v=Math.cos(a),r=Math.sqrt(Math.max(0,1-y*y));
  const x=u*r*(.98+.07*y-.16*Math.max(0,-y));
  const X=Math.abs(x);
  const relief=(cx,cy,w,h)=>Math.exp(-(((X-cx)/w)**2+((y-cy)/h)**2));
  const nose=.12*relief(0,-.08,.105,.27)+.14*relief(0,-.245,.124,.08)+.06*relief(.108,-.265,.076,.044);
  const orbit=.071*relief(.39,.115,.34,.08)-.125*relief(.394,-.018,.255,.111);
  const cheek=.085*relief(.51,-.196,.29,.162);
  const lips=.067*relief(.061,-.408,.131,.035)+.064*relief(0,-.49,.18,.045);
  const jaw=.125*relief(0,-.691,.38,.249)+.103*relief(0,-.45,.38,.22);
  return [x,y,v*r+Math.max(v,0)*(nose+orbit+cheek+lips+jaw)];
 }
 for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
  const a=i*2*Math.PI/n,y=j*2/rows-1;
  const delta=(p,q)=>p.map((v,k)=>v-q[k]);
  const A=delta(point(a+.002,y),point(a-.002,y)),B=delta(point(a,y+.002),point(a,y-.002));
  const N=[A[1]*B[2]-A[2]*B[1],A[2]*B[0]-A[0]*B[2],A[0]*B[1]-A[1]*B[0]];
  vertices.push(...point(a,y),...N.map(v=>v/(Math.hypot(...N)||1)));
  const k=j*(n+1)+i;
  if(i<n&&j<rows)indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
 }
 return {vertices,indices};
}
