// The supplied 121-frame hand turn is a single continuous performance.
// These device-centre anchors (source pixels, every fifth frame) follow the
// emboss through the turn. The matching still has its own alignment.
const path = [
  [499,386],[500,386],[502,386],[509,384],[516,386],
  [526,386],[536,388],[547,387],[557,389],[568,391],
  [578,393],[588,395],[597,398],[606,400],[616,403],
  [624,405],[632,407],[639,409],[645,411],[650,410],
  [651,412],[652,413],[651,412],[652,412],[653,411]
];
function mark(progress) {
  const n = Math.min(23.999, progress * 24);
  const i = Math.floor(n), f = n-i;
  const pos = path[i].map((v, j) => v + f * (path[i+1][j]-v));
  return [pos[0]/1244, pos[1]/1664, .99-.21*Math.min(1,Math.abs(progress-.38)*2.55), .02+.26*progress];
}

const vertex = `
  attribute vec2 point;
  varying vec2 uv;
  void main() {
    gl_Position=vec4(point,0.,1.);
    uv=vec2(.5+.5*point.x,.5-.5*point.y);
  }`;
const keyer = `
  precision highp float;
  uniform sampler2D photo;
  uniform vec4 badge;
  uniform vec3 cell;
  vec3 photoAt(vec2 point) {
    return texture2D(photo,cell.xy + clamp(point,.0015,.9985)*cell.z).rgb;
  }
  varying vec2 uv;
  float ellipse(vec2 p,vec2 radii){
    return 1.0 - smoothstep(.92,1.04,length(p/radii));
  }
  float stones(vec2 p) {
    return max(ellipse(p-vec2(0.,-36.),vec2(25.,12.)),
          max(ellipse(vec2(p.x,p.y+p.x*.085),vec2(41.,15.)),
              ellipse(p-vec2(0.,40.),vec2(55.,18.))));
  }
  void main(){
    vec3 color=photoAt(uv);
    float d=color.g-max(color.r,color.b);
    float alpha=1.-smoothstep(.10,.38,d);
    if(alpha<.002) { gl_FragColor=vec4(0.); return; }
    color.g=mix(color.g,.96*max(color.r,color.b),smoothstep(.05,.16,d));
    // Match the cool face and knitted cuff to the page, preserving warm skin,
    // the original amber edge light and the surface reflections.
    vec2 p=(uv-badge.xy)*vec2(1244.,1664.);
    float face=(1.-smoothstep(.005,.079,color.r-color.g))*(1.-smoothstep(.135,.26,color.g-color.b));
    face*=1.-smoothstep(.36,.445,uv.y);
    float cuff=smoothstep(.58,.70,uv.y)*smoothstep(.005,.07,color.b-color.r);
    float light=dot(color,vec3(.3,.6,.1));
    float cover=1.-smoothstep(36.,50.,length(p));
    vec3 above=photoAt(uv-vec2(0.,.032));
    vec3 below=photoAt(uv+vec2(0.,.032));
    light=mix(light,dot((above+below)*.5,vec3(.3,.6,.1)),cover);
    float shine=smoothstep(.48,1.,light);
    vec3 enamel=vec3(.32,.58,1.31)*light + vec3(.64,.52,.23)*shine;
    color=mix(color,enamel,max(face,cover));
    color=mix(color,vec3(.39,.72,1.63)*light,cuff);
    vec2 local=mat2(1.,-badge.w,badge.w,1.)*p;
    local.x/=badge.z;
    color=mix(color,vec3(.035,.095,.28),stones(local-vec2(1.,3.))*.6);
    color=mix(color,vec3(.76,.85,1.)+light*.29,stones(local));
    gl_FragColor=vec4(color*alpha,alpha);
  }`;
// Use pre-sampled frames of the supplied clip, keeping the first, face-on
// and last poses. No playback clock, runtime seek or autoplay dependency.
export function handRenderer(canvas, image) {
  const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, premultipliedAlpha:true});
  if (!gl) return;
  function shader(kind, src) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(src) {
    const p = gl.createProgram();
    gl.attachShader(p,shader(gl.VERTEX_SHADER,vertex));
    gl.attachShader(p,shader(gl.FRAGMENT_SHADER,src));
    gl.bindAttribLocation(p,0,'point');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  const key=program(keyer);
  const center=gl.getUniformLocation(key,'badge');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  const cell=gl.getUniformLocation(key,'cell');
  gl.useProgram(key);
  gl.viewport(0,0,canvas.width,canvas.height);

  const compact = matchMedia('(max-width: 759px)').matches || navigator.deviceMemory <= 4 ||
    navigator.connection?.saveData || gl.getParameter(gl.MAX_TEXTURE_SIZE)<2880;
  const [series, last] = compact ? ['compact',30] : ['turn',60];
  // Four columns by four rows per sheet. Each cell is a real video frame.
  const sheets=[];
  let current, pos=.36, desired=false, loading=false, failed=false;

  function upload(img){
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    if(gl.getError()!==gl.NO_ERROR) throw new Error('Texture upload failed');
    return texture;
  }
  function still(){
    image.hidden=false;
    canvas.hidden=true;
    current=undefined;
  }
  function draw(index){
    if(current===index || gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D,sheets[index >> 4]);
    gl.uniform4fv(center,mark(index/last));
    gl.uniform3f(cell,(index%4)/4,((index>>2)%4)/4,.25);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(current===undefined) {
      canvas.hidden=false;
      image.hidden=true;
    }
    current=index;
  }
  async function load(){
    if(loading || failed || sheets.length*16>last) return;
    loading=true;
    try{
      while(desired && sheets.length*16<=last) {
        const sheet=new Image();
        sheet.src='/media/'+series+'-'+(sheets.length+1)+'.webp';
        await sheet.decode();
        if(gl.isContextLost()) return;
        sheets.push(upload(sheet));
      }
      if(sheets.length*16>last) canvas.dataset.frames=last+1;
    } catch {
      failed=true;
      sheets.forEach(texture=>gl.deleteTexture(texture));
      sheets.length=0;
      still();
    } finally {
      loading=false;
    }
  }
  canvas.addEventListener('webglcontextlost',()=>{
    failed=true;
    still();
  });
  return {
    stream(enabled) {
      desired=enabled;
      if(enabled) load();
    },
    still,
    follow(x,dt){
      if(!desired || failed || sheets.length*16<=last) return;
      const n=Math.min(1,Math.max(0,.5+(x-.5)*1.12));
      const target=n<=.5 ? n*.72 : .36+(n-.5)*1.28;
      pos+=(target-pos)*(1-Math.exp(-9*dt));
      draw(Math.round(pos*last));
    }
  };
}
