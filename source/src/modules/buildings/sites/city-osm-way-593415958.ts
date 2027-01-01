import { MODE, SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type Wall } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const LAMP = P(0xffd9a0, SURF.lamp);


const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function glaze(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, o = 0.03, frame?: number, cols = 1, rows = 1, bits = 0) {
  const st = k.detail.style, src = st.win.mode ? st.win : st.ground?.win ?? st.win;
  const lift = Math.round((y - k.model.base) * 10) / 10;
  const win: Win = { ...src, deep: undefined, splay: undefined, slab: undefined, mode: MODE.punched, group: 1, band: 0, uneven: 0, fit: 0, lift, base: undefined,
    w, h, sill: 0, floorH: h, recess: 0.12, cols, rows, barred: true, trimBits: bits, frame: frame ?? src.frame, frameW: src.frameW || 0.06 };
  const id = k.kit.id(`${k.model.id}|${w}|${h}|${lift}|${win.frame}|${cols}|${rows}|${bits}`, win);
  k.m.paint(P(win.frame), id, w).wall(e, c - w / 2, c + w / 2, y, y + h, w * (Math.abs(Math.round(c * 3)) % 20), 0, o);
}


function reveal(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, t: number, d: number, surf: Surf) {
  const a = c - w / 2, b = c + w / 2;
  k.m.paint(surf);
  k.m.relief(e, a - t, a, y, y + h, d);
  k.m.relief(e, b, b + t, y, y + h, d);
  k.m.relief(e, a - t, b + t, y + h, y + h + t, d);
}


function eachWindow(w: Wall, f: (c: number, y: number, wd: number, h: number) => void) {
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) f(p.a + (i + 0.5) * p.bw, p.base + r * p.win.floorH + p.win.sill, p.win.w, p.win.h);
  }
}


function backing(k: MassSite, w: Wall) {
  if (k.lod === 2 || !w.fit?.panels.length) return;
  const e = w.e, gaps = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.3, o.s + o.w / 2 + 0.3]).concat(w.taken.map(([a, b]) => [a, b])).sort((a, b) => a[0] - b[0]);
  k.m.paint(w.style.wall);
  let s = 0.1;
  for (const [a, b] of [...gaps, [e.len - 0.1, e.len]]) { if (a - s > 3) k.m.wall(e, s, a, k.mass.y0, k.top - 0.1, s, 0, -0.4); s = Math.max(s, b); }
}
type Line = [number, string];
const GLYPHS = '#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{|}~!';
function letters(k: MassSite, e: Edge, [width, data]: Line, c: number, y: number, h: number, o: number) {
  const n = (i: number) => GLYPHS.indexOf(data[2 * i]) * 91 + GLYPHS.indexOf(data[2 * i + 1]);
  const nv = n(0), first = k.m.nv;
  for (let i = 0; i < nv; i++) {
    const u = n(1 + 2 * i) / 400, v = n(2 + 2 * i) / 400 - 1, [x, yy, z] = at(e, c + (u - width / 2) * h, y + v * h, o);
    k.m.v(x, yy, z, e.nx, 0, e.nz, u, v);
  }
  for (let i = 1 + 2 * nv; i < data.length / 2; i += 3) k.m.tri(first + n(i), first + n(i + 1), first + n(i + 2));
}
const NAME: Line = [5.284, '(N##(H##,m$f,m$|,l%4,i%G,c%X,[%h,Q%u,F&#,9&-,+&5+w&:+f&=+S&>+@&=+-&:*w&4*f&-*U&#*G%t*:%g*/%V*%%E)z%3)u$z)r$d)q#w)q#w(H#w*W$V*W$i*X$x*]%(*c%3*k%:*u%@+$%C+2%D+@%C+N%@+[%:+h%3+r%(+z$x,#$h,&$V,(#w,(&q(H&q+d(d+d(d+/(g+/(l+<(r+G(z+Q)&+Y)1+`)<+e)G+g)S+h)Z+h)b+g)h+g)n+e)n*y)k*y)h*z)d*{)_*{)Y*|)T*|)O*|)K*})=*{)1*x)%*s(y*k(q*b(k*V(h*J(f*=(f(H+e(B+O(C+:(G+((M*r(V*c(a*T(n*H(|*>)1*7)C*1)V*.)l*-*&*.*=*1*R*7*g*>*y*H+.*T+<*c+I*r+S+(+]+:+c+O+g+e+h+{+g,4+c,F+],X+S,h+I,v+<-%+.-/*y-7*g-=*R-@*=-A*&-@)l-=)V-7)C-/)1-%(|,v(n,h(a,X(V,F(M,4(G+{(C+e)%+u)(,%)-,1)5,:)@,A)N,F)_,I)p,J*&,I*:,F*K,A*[,:*j,1*u,%*}+u+%+e+(+U+%+H*}+=*u+4*j+-*[+(*K+$*:+#*&+$)p+()_+-)N+4)@+=)5+H)-+U)(-u(H-u+d.e+d.h+).o+8.w+E/#+P//+Y/;+`/G+e/T+h/b+i/}+d06+W0G+B0T+#0[+40e+B0o+N0|+W1-+_1;+e1J+h1Y+i1n+g2#+b24+Y2C+M2O+>2W+-2]*t2_*]2_(H1i(H1i*M1i*Y1f*d1b*m1[*t1S*y1K*}1B+#19+#1.*!1#*}0x*x0q*r0k*j0g*a0d*V0c*K0c(H/p(H/p*O/p*Z/m*d/i*l/c*s/[*y/S*}/K+#/A+#/6*!/-*}/$*x.y*r.s*j.n*`.k*T.j*G.j(H3B(H3B+d48+d48(H68(B5z(D5b(H5L(O59(Y5)(g4y(v4p)+4j)?5Y)L5b):5o)-6#)$6:(~6E(!6O)#6W)&6`)+6e)06j)56l);6m)A6k)L6c)T6V)[6E)a5m)l5G)x5,*.4w*F4r*f4t*z4{+05*+@59+N5K+Y5b+b5z+f69+h6S+g6j+b6~+[73+Q7B+E7M+87V+(7[*s6p*f6m*n6i*t6d*z6^*!6V+(6N++6E+-6:+-61+-6(++5|+(5u+$5o*|5k*w5h*q5h*k5h*e5j*`5l*[5p*W5u*S5|*P6(*M62*J6i*@73*47N)!7_)h7d)J7c);7`).7Y(}7R(r7I(g7=(^71(U6~(N6o(I6^(E6K(C9g(B9P(C9;(G9((M8r(U8c(`8T(m8H({8>)/87)A81)U8.)l8,*%8.*=81*R87*g8>*y8H+-8T+<8b+I8r+S9%+]99+c9L+g9c+h9v+g:,+d:=+_:N+V:^+M:k+A:w+4;%+#;.*n;4*Y;7*B;9**;9)o8})o8!)^9&)N9-)A96)79@).9L)(9Y)$9h)#9r)#9|)%:()):0)-:7)2:=)8:B)?:F)G;4):;-)(:!(t:r(f:c(Y:O(O:;(H:#(D8~*F:F*F:D*S:@*a::*l:3*u:+*}9|+%9q+)9c+*9U+)9I+%9>*|95*t9-*k9(*`9#*S###A#S###@#?#?#>#=#?#=#<#?#<#;#?#;#:#?#:#9#?#9#8#?#8#7#?#7#6#?#6#5#?#5#4#?#4#3#?#3#2#?#2#1#1#0#/#1#/#.#1#.#-#1#-#,#1#,#+#1#+#*#1#*#)#1#)#(#1#(#&#1#&#%#1#%#$#$###S#$#S#R#$#R#Q#$#Q#P#A###?#1#$#P#1#P#O#1#O#N#1#N#M#1#M#L#1#L#K#1#K#J#1#J#I#1#I#H#1#H#G#1#G#F#1#F#E#B#A#?#?#1#E#?#E#D#?#D#C#?#C#B#U#T#w#U#w#v#U#v#u#U#u#t#U#t#s#U#s#r#U#r#q#g#f#e#g#e#d#g#d#c#g#c#b#g#b#a#g#a#`#g#`#_#g#_#^#g#^#]#g#]#[#g#[#Z#g#Z#Y#W#V#U#W#U#q#W#q#p#W#p#o#W#o#n#W#n#m#W#m#l#W#l#k#W#k#j#W#j#i#W#i#h#h#g#Y#h#Y#X#h#X#W$($e$d$($d$c$($c$b$($b$a$($a$`$($`$_$f$e$($f$($&$f$&$%$f$%$$$f$$$#$f$##!$f#!#~$f#~#}$f#}#|$f#|#{$f#{#z#z#y#x#z#x$K#z$K$J#z$J$I#z$I$H#z$H$G#z$G$F#z$F$E#z$E$D#z$D$C#z$C$B#z$B$A#z$A$@$@$?$>$@$>$=$@$=$<$@$<$;$@$;$:$@$:$9$@$9$8$@$8$7$@$7$6$@$6$5$@$5$4$@$4$3$@$3$2$2$1$0$2$0$/$2$/$.$2$.$-$2$-$,$2$,$+$2$+$*$2$*$)$2$)$($2$($_$2$_$^$2$^$]$2$]$[$2$[$Z$2$Z$Y$g$f#z$@$2$Y$@$Y$X$@$X$W$@$W$V$@$V$U$@$U$T$@$T$S$@$S$R$@$R$Q$@$Q$P$@$P$O$@$O$N$h$g#z#z$@$N#z$N$M#z$M$L#z$L$l#z$l$k#z$k$j#z$j$i#z$i$h$n$m%W$n%W%V$n%V%U$n%U%T$n%T%S$n%S%R%F%E%D%F%D%C%F%C%B%F%B%A%F%A%@%F%@%?%F%?%>%F%>%=%3%2%1%3%1%0%3%0%/%3%/%.%3%.%-%3%-%,%3%,%+%3%+%*%3%*%)%)%(%&%)%&%%%)%%%$%)%$%#%)%#$!%)$!$~%)$~$}%)$}$|$|${$z$|$z$y$|$y$x$|$x$w$|$w$v$|$v$u$|$u$t$|$t$s$|$s$r$|$r$q$|$q$p$p$o$n$p$n%R$p%R%Q$p%Q%P$p%P%O$p%O%N$p%N%M%G%F%=%4%3%)$|$p%M$|%M%L$|%L%K$|%K%J$|%J%I$|%I%H$|%H%G$|%G%=$|%=%<$|%<%;%5%4%)%)$|%;%)%;%:%)%:%9%)%9%8%)%8%7%)%7%6%)%6%5%Y%X%[%Y%[%Z%^%]&X%^&X&W%^&W&V%^&V&U%^&U&T%^&T&S%^&S&R%^&R&Q%^&Q&P%^&P&O%^&O&N%^&N&M%^&M&L&L&K&J&L&J&I&L&I&H&L&H&G&L&G&F&1&0&/&1&/&.&1&.&-&1&-&,&1&,&+&1&+&*&1&*&)&1&)&(&(&&&%&(&%&$&(&$&#&(&#%!&(%!%~&(%~%}&(%}%|&(%|%{&(%{%z%z%y%x%z%x%w%z%w%v%z%v%u%g%f%e%g%e%d%g%d%c%g%c%b%g%b%a%g%a%`%g%`%_%g%_%^&2&1&(%h%g%^&3&2&(%i%h%^&4&3&(%j%i%^&5&4&(%k%j%^&6&5&(%l%k%^&7&6&(%m%l%^&8&7&(%n%m%^%n%^&L&9&8&(%o%n&L&:&9&(%p%o&L&;&:&(%q%p&L&<&;&(&<&(%z%r%q&L&=&<%z%s%r&L%s&L&F%s&F&E%s&E&D%s&D&C&>&=%z%t%s&C&?&>%z%u%t&C&@&?%z%z%u&C%z&C&B%z&B&A%z&A&@&g(=(M&g(M(L&g(L(K&g(K(J&g(J(I(>(=&g(>&g&f(>&f&e(>&e&d&d&c&b&d&b&a&d&a&`&d&`&_&d&_&^&d&^&]&d&]&[&d&[&Z&d&Z&Y&d&Y(<&d(<(;&d(;(:(:(9(8(:(8(7(:(7(6(:(6(5(:(5(4(:(4(3(:(3(2(:(2(1(:(1(0(:(0(/(:(/(.(:(.(-(:(-(,(:(,(+(:(+(*(:(*()(#&!&~(#&~&}(#&}&|&|&{&z&|&z&y&|&y&x&|&x&w&|&w&v&|&v&u&|&u&t&|&t&s&|&s&r&|&r&q&|&q&p&|&p&o&|&o&n&n&m&l&n&l&k&n&k&j&n&j&i&n&i&h&n&h&g&n&g(I&n(I(H&n(H(G&n(G(F&n(F(E&n(E(D&d(:()&d()((&d(((&&d(&(%&d(%($&d($(#&d(#&|&|&n(D&|(D(C&|(C(B&|(B(A&|(A(@&|(@(?&|(?(>&|(>&d'];
const SUB: Line = [10.284, '*g##(H##,m#m,m#m*~%q*~%q,m&],m&](H%q(H%q*@#m*@#m(H)y(B)[(D)B(J)*(U(r(d(b(v(S)0(I)H(D)d(B*%(C*D(I*`(S*x(a+2(q+D))+S)?+_)X+f)u+h*1+f*G+a*^+W*q+J+%+:+4+%+>*i+E*K+G**+G)p),)p)/)W)7)C)C)3)R)&)e(|)z(z*-({*:(~*F)(*P)/*X)9*^)E+B)7+9(}+*(i*r(X*Y(L*=(D),*D*_*D*Z*X*S*j*I*y*<+&*,+.)u+0)a+.)O+&)A*x)7*i)0*W,}(B,j(C,X(F,H(L,:(T,.(_,#(l+y(z+u)/+s)A+u)V+{)i,()w,4*%,B*/,R*6,e*;,x*?-/*A-F*D-Y*G-h*I-r*M-x*S-z*]-z*_-x*l-t*x-l+$-b+,-T+0-D+1-4+0-%+,,v+%,m*z,f*q,a*g+|*u,++1,;+D,O+T,i+_-&+f-D+h-R+g-a+f-p+c-~+_./+X.;+Q.G+I.P+>.X+2.`*!.c*n.d*[.d(H-}(H-}(r-z(r-r(f-g(Z-Y(P-I(H-6(C-3(w-G(y-X(!-g)--r):-x)I-z)Y-z)}-v){-p)x-i)w-a)u-W)s-N)r-E)p-=)o-7)n-()k,w)g,l)a,c)Y,^)O,[)B,])6,b),,j)$,t({-$(x0=,m0=(H/S(H/S,m2]+d2]+,1~+,1~)B1!)82$)02))*2/)$26(!2@(~2D(~2H(~2M(!2R)#2V)$2Z)$2f(J2^(H2U(G2M(E2E(E2=(D26(D1w(F1a(N1O(Y1B(k1:(!17)<17+,0i+,0i+d17+d17,P1~,P1~+d3!*B3!(H39(H39,m3~,m3~+,49+M4W+a4~+h5?+e5X+Z5n+I5~+36+*s6.*Q6.(H5C(H5C*F5A*Y5<*i53*v5(+#4u+*4d+,4R+*4C+#45*v4+*h4$*V8D(B8((D7k(J7S(U7@(e7/(w6~)16t)I6n)e6l*%6n*D6t*a6~*y7/+37@+E7S+T7k+_8(+f8D+h8e+e9$+]9>+N9S+;9c+#9l*e9**V9$*e8y*r8o*|8d+(8U+-8E+.8/++7x*~7j*n7`*Y7Y*A7W*&7X)q7[)`7`)P7f)B7o)67x),8()$86(}8E({8U(}8d)%8p).8z)99$)F9*)U9m)G9c)+9S(p9?(]9%(M8e(E;E(B;3(C:~(F:n(L:`(T:S(_:I(l:B(z:=)/:<)A:>)V:C)i:L)w:X*%:h*/:x*6;.*;;@*?;S*A;l*D;!*G<1*I<:*M<@*S<B*]<B*_<A*l<<*x<5+$<++,;z+0;j+1;Y+0;K+,;?+%;6*z;/*q;**g:D*u:P+1:`+D:u+T;1+_;L+f;j+h;x+g<*+f<8+c<F+_<T+X<a+Q<l+I<v+><~+2=(*!=,*n=-*[=-(H<E(H<E(r<B(r<;(f<0(Z;!(P;o(H;[(C;W(w;l(y;}(!<0)-<:):<A)I<C)Y<C)}<?){<9)x<2)w<))u;|)s;s)r;k)p;c)o;[)n;M)k;?)g;4)a;+)Y;%)O;#)B;%)6;+),;3)$;=({;I(x=x(H=x+d>a+d>a+1>d+1>k+A>t+N?#+Y?2+b?B+g?R+h?[+h?d+g?m+f?m+$?i+%?d+&?_+&?W+(?Q+(?K+)?8+&?(*}>v*r>k*e>e*U>c*C>c(HAk(BAM(DA3(J@x(U@d(d@R(v@E)0@;)H@5)d@3*%@5*D@;*`@E*x@R+2@c+D@w+SA1+_AJ+fAf+hA~+fB9+aBN+WBc+JBs+:C%+%C0*iC6*KC9**C9)p@z)p@})WA()CA4)3AD)&AV(|Al(zAz({B,(~B7)(BA)/BI)9BO)EC4)7C*(}Bx(iBd(XBJ(LB.(D@z*DBP*DBL*XBE*jB;*yB.+&Az+.Ag+0AR+.AA+&A3*xA(*i@}*WEt*UEt)xCv)xCv*UFh(HFh,mG^,mI1*FI8*:I@*,IH)yIQ)iIY)WIc)CIb)WIa)kI`)~I_*3I_*CI_*PI_,mJK,mJK(HIU(HH3*XH,*dH%*oG|*zGu+*Go+6Gh+BGa+PGX+`GO+pGQ+XGR+AGS+,GT*vGT*fGU*YGU(HLh(BLK(DL1(JKu(UKa(dKP(vKB)0K8)HK3)dK1*%K3*DK8*`KB*xKO+2K`+DKt+SL.+_LG+fLd+hL|+fM6+aML+WM`+JMq+:M!+%N.*iN4*KN6**N6)pKw)pKz)WL%)CL2)3LA)&LS(|Li(zLx({M)(~M5)(M?)/MG)9ML)EN1)7N((}Mu(iMa(XMH(LM,(DKw*DMM*DMI*XMC*jM9*yM++&Lw+.Ld+0LO+.L>+&L0*xL%*iK{*WNs(HNs+dO^+dO^(HO:,3O/,4O%,8Ny,>Ns,FNo,ONm,YNo,dNs,mNy,uO%,{O/,!O:-#OD,!ON,{OW,uO^,mOb,dOd,YOb,OO^,FOW,>ON,8OD,4Q7,mQ7(HPL(HPL,m#$###/#$#/#.#-#,#+#-#+#*#*#)#(#&#%#$#&#$#.#&#.#-#-#*#(#-#(#&#:#a#m#:#m#l#:#l#k#:#k#j#b#a#:#b#:#9#b#9#8#8#7#6#8#6#5#8#5#4#8#4#3#8#3#2#8#2#1#8#1#0#8#0#`#`#_#^#`#^#]#`#]#[#`#[#Z#`#Z#Y#`#Y#X#`#X#W#`#W#V#`#V#U#`#U#T#`#T#S#`#S#R#`#R#Q#`#Q#P#M#L#K#M#K#J#J#I#H#J#H#G#J#G#F#J#F#E#J#E#D#J#D#C#J#C#B#J#B#A#J#A#@#@#?#>#@#>#=#@#=#<#@#<#;#@#;#:#@#:#j#@#j#i#@#i#h#@#h#g#@#g#f#8#`#P#8#P#O#8#O#N#8#N#M#8#M#J#J#@#f#J#f#e#J#e#d#J#d#c#J#c#b#J#b#8#w$k$j#w$j$i#w$i$h#w$h$g$c$b$a$c$a$`$c$`$_$c$_$^$c$^$]$c$]$[$l$k#w$l#w#v$l#v#u$l#u#t$l#t#s$l#s#r$l#r#q$l#q#p$l#p#o$l#o#n#n$S$R#n$R$Q#n$Q$P#n$P$O#n$O$N$M$L$K$M$K$J$M$J$I$M$I$H$M$H$G$M$G$F$M$F$E$M$E$D$M$D$C$M$C$B$B$A$@$B$@$?$B$?$>$B$>$=$B$=$<$B$<$;$B$;$:$B$:$9$B$9$8$8$7$6$8$6$5$8$5$4$8$4$3$8$3$2$$$##!$$#!#~$$#~#}$$#}#|$$#|#{$$#{#z$$#z#y$$#y#x$$#x#w$$#w$g$$$g$f$$$f$e$$$e$d$$$d$c$$$c$[$m$l#n$N$M$B$B$8$2$B$2$1$B$1$0$B$0$/$B$/$.$B$.$-$B$-$,$B$,$+$B$+$*$%$$$[$n$m#n$&$%$[$o$n#n$($&$[$p$o#n$)$($[$T$p#n$T#n$N$*$)$[$U$T$N$B$*$[$B$[$Z$V$U$N$N$B$Z$N$Z$Y$N$Y$X$N$X$W$N$W$V$r$q$t$r$t$s$v$u%<%<%;%:%<%:%9%9%8%7%9%7%6%6%5%4%6%4%3%6%3%2%6%2%1%6%1%0%6%0%/%6%/%.%.%-%,%.%,%+%.%+%*%.%*%)%.%)%(%.%(%&%.%&%%%.%%%$%.%$%#%.%#$!%.$!$~%.$~$}%.$}$|%.$|${%.${$z$w$v%<$w%<%9$w%9%6%6%.$z%6$z$y%6$y$x%6$x$w%N%M%L%N%L%K%N%K%J%N%J%I%N%I%H%N%H%G%N%G%F%F%E%D%F%D%C%F%C%B%B%A%@%B%@%?%B%?%>%B%>%=%B%=%Y%B%Y%X%B%X%W%B%W%V%B%V%U%B%U%T%O%N%F%F%B%T%F%T%S%F%S%R%F%R%Q%F%Q%P%F%P%O%[%Z&9%[&9&8%[&8&7%[&7&6%[&6&5%[&5&4&4&3&2&4&2&1&4&1&0&4&0&/&4&/&.%u%t%s%u%s%r%u%r%q%u%q%p%u%p%o%u%o%n%n%m%l%n%l%k%n%k%j%n%j%i%n%i%h%n%h%g%n%g%f%n%f%e%n%e%d%d%c%b%d%b%a%d%a%`%d%`%_%d%_%^%d%^%]%d%]%[%[&4&.%[&.&-%[&-&,%[&,&+%[&+&*%[&*&)%[&)&(%[&(&&%v%u%n%d%[&&%d&&&%%d&%&$%d&$&#%d&#%!%d%!%~%d%~%}%d%}%|%w%v%n%n%d%|%n%|%{%n%{%z%n%z%y%n%y%x%n%x%w&C(7(6&C(6(5&C(5(4&C(4(3(/(.(-(/(-(,(/(,(+(/(+(*(/(*()(/()(((8(7&C(8&C&B(8&B&A(8&A&@(8&@&?(8&?&>(8&>&=(8&=&<(8&<&;(8&;&:&:&|&{&:&{&z&:&z&y&:&y&x&:&x&w&v&u&t&v&t&s&v&s&r&v&r&q&v&q&p&v&p&o&v&o&n&v&n&m&v&m&l&v&l&k&k&j&i&k&i&h&k&h&g&k&g&f&k&f&e&k&e&d&k&d&c&k&c&b&k&b&a&a&`&_&a&_&^&a&^&]&a&]&[&a&[&Z&M&L&K&M&K&J&M&J&I&M&I&H&M&H&G&M&G&F&M&F&E&M&E&D&M&D&C&M&C(3&M(3(2&M(2(1&M(1(0&M(0(/&M(/(((9(8&:&w&v&k&k&a&Z&k&Z&Y&k&Y&X&k&X&W&k&W&V&k&V&U&k&U&T&k&T&S&k&S&R&N&M(((:(9&:&O&N(((;(:&:&P&O(((<(;&:&Q&P((&}(<&:&}&:&w&R&Q((&~&}&w&k&R((&k(((&&!&~&w&w&k(&&w(&(%&w(%($&w($(#&w(#&!(>(=(X(>(X(W(>(W(V(>(V(U(>(U(T(L(K(J(L(J(I(L(I(H(L(H(G(L(G(F(L(F(E(L(E(D(L(D(C(L(C(B(@(?(>(@(>(T(@(T(S(@(S(R(@(R(Q(@(Q(P(@(P(O(@(O(N(M(L(B(A(@(N(N(M(B(N(B(A(d).):(d):)9(d)9)8(d)8)7)/).(d)/(d(c)/(c(b(b(a(`(b(`(_(b(_(^(b(^(](b(]([(b([(Z(b(Z(Y(b(Y)-)-),)+)-)+)*)-)*)))-)))()-)()&)-)&)%)-)%)$)-)$)#)-)#(!)-(!(~)-(~(})-(}(|)-(|({)-({(z(w(v(u(w(u(t(t(s(r(t(r(q(t(q(p(t(p(o(t(o(n(t(n(m(t(m(l(t(l(k(t(k(j(j(i(h(j(h(g(j(g(f(j(f(e(j(e(d(j(d)7(j)7)6(j)6)5(j)5)4(j)4)3(b)-(z(b(z(y(b(y(x(b(x(w(b(w(t(t(j)3(t)3)2(t)2)1(t)1)0(t)0)/(t)/(b)<);)>)<)>)=)@)?)d)@)d)c)@)c)b)@)b)a)@)a)`)@)`)_)@)_)^)@)^)])])[)Z)])Z)Y)])Y)X)])X)W)])W)V)])V)U)])U)T)])T)S)])S)R)])R)Q)Q)P)O)Q)O)N)Q)N)M)Q)M)L)Q)L)K)Q)K)J)Q)J)I)Q)I)H)H)G)F)H)F)E)H)E)D)H)D)C)H)C)B)H)B)A)H)A)@)H)@)])H)])Q)o*9*E)o*E*D)o*D*C)o*C*B*:*9)o*:)o)n*:)n)m)m)l)k)m)k)j)m)j)i)m)i)h)m)h)g)m)g)f)m)f)e)m)e*8*8*7*6*8*6*5*8*5*4*8*4*3*8*3*2*8*2*1*8*1*0*8*0*/*8*/*.*8*.*-*8*-*,*8*,*+*8*+***8***)*%*$*#*%*#)!)!)~)})!)})|)!)|){)!){)z)!)z)y)!)y)x)!)x)w)!)w)v)!)v)u)u)t)s)u)s)r)u)r)q)u)q)p)u)p)o)u)o*B)u*B*A)u*A*@)u*@*?)u*?*>)m*8*))m*)*()m*(*&)m*&*%)m*%)!)!)u*>)!*>*=)!*=*<)!*<*;)!*;*:)!*:)m*G*F*I*G*I*H*K*J*b*K*b*a*K*a*`*K*`*_*K*_*^*K*^*]*K*]*[*K*[*Z*K*Z*Y*K*Y*X*K*X*W*K*W*V*K*V*U*K*U*T*K*T*S*K*S*R*K*R*Q*K*Q*P*K*P*O*K*O*N*K*N*M*K*M*L*d*c*f*d*f*e'];
const NAME_FAR: Line = [5.284, '$K##(H##,m$f,m%X,[&-,+&>+@&-*U%V*%$d)q#w)q#w(H#w*W$V*W%3*k%D+@%3+r$V,(#w,(&q(H&q+d(d+d(d+/(g+/)&+Y)S+h)n+e)n*y)_*{)K*}(y*k(f*=(f(H+e(B*r(V*>)1*-*&*>*y*r+S+e+h,X+S-/*y-A*&-/)1,X(V+e)%,:)@,J*&,:*j+e+(+4*j+#*&+4)@-u(H-u+d.e+d.h+)//+Y/b+i0T+#0|+W1Y+i2C+M2_*]2_(H1i(H1i*M1[*t19+#0q*r0c*K0c(H/p(H/p*O/c*s/A+#.y*r.j*G.j(H3B(H3B+d48+d48(H68(B59(Y4j)?5Y)L6:(~6`)+6m)A6E)a5m)l4r*f59+N69+h73+Q7[*s6p*f6^*!6:+-5u+$5h*k5p*W62*J6i*@7d)J7R(r6~(N9g(B8r(U8>)/8,*%8>*y8r+S9c+h:N+V;%+#;9**;9)o8})o96)79h)#:0)-:F)G;4)::c(Y8~*F:F*F:3*u9c+*95*t###/#5###.#-#-#,#+#-#+#*#-#*#)#)#(#&#)#&#%#$###5#$#5#4#$#4#3#/###-#%#$#3#0#/#-#)#%#3#)#3#2#)#2#1#1#0#-#1#-#)#7#6#C#7#C#B#7#B#A#?#>#=#?#=#<#?#<#;#?#;#:#?#:#9#9#8#7#9#7#A#9#A#@#9#@#?#G#V#U#W#V#G#W#G#F#W#F#E#W#E#D#W#D#O#O#N#M#O#M#L#O#L#K#K#J#I#K#I#H#H#G#U#H#U#T#P#W#O#K#H#T#K#T#S#K#S#R#Q#P#O#O#K#R#O#R#Q#Y#X#r#Y#r#q#Y#q#p#m#l#k#m#k#j#m#j#i#m#i#h#f#e#d#f#d#c#f#c#b#f#b#a#a#`#_#_#^#]#_#]#[#[#Z#Y#[#Y#p#[#p#o#n#m#h#g#f#a#_#[#o#_#o#n#_#n#h#h#g#a#h#a#_#t#s#v#t#v#u#x#w$3#x$3$2#x$2$1$1$0$/$1$/$.$*$)$($*$($&$*$&$%$*$%$$$$$##!$$#!#~#{#z#y#{#y#x$+$*$$#|#{#x#|#x$1$,$+$$#}#|$1#}$1$.$-$,$$#~#}$.$.$-$$$.$$#~$7$F$J$G$F$7$7$6$5$7$5$4$4$E$D$4$D$C$4$C$B$4$B$A$4$A$@$?$>$=$=$<$;$=$;$:$:$9$8$:$8$7$:$7$J$:$J$I$:$I$H$7$4$@$7$@$?$7$?$=$=$:$H$=$H$G$=$G$7'];
const SUB_FAR: Line = [10.284, '%y##(H##,m#m,m#m*~%q*~%q,m&],m&](H%q(H%q*@#m*@#m(H)y(B)*(U(S)0(B*%(S*x))+S)u+h*^+W+4+%+G**+G)p),)p)C)3)z(z*F)(*^)E+B)7*r(X),*D*_*D*I*y)u+0)A*x,}(B,H(L,#(l+s)A,()w,R*6-/*A-h*I-z*]-z*_-l+$-D+1,v+%,a*g+|*u,O+T-D+h-p+c.;+Q.X+2.d*[.d(H-}(H-}(r-z(r-Y(P-3(w-g)--z)Y-z)}-i)w-N)r-7)n,l)a,[)B,j)$0=,m0=(H/S(H/S,m2]+d2]+,1~+,1~)B2))*2@(~2M(!2Z)$2f(J2M(E26(D1O(Y17)<17+,0i+,0i+d17+d17,P1~,P1~+d3!*B3!(H39(H39,m3~,m3~+,4~+h5n+I6.*Q6.(H5C(H5C*F53*v4d+,45*v8D(B7S(U6~)16l*%6~*y7S+T8D+h9>+N9l*e9**V8o*|8E+.7j*n7W*&7`)P7x),8E({8p).9*)U9m)G9?(];E(B:n(L:I(l:<)A:L)w:x*6;S*A<1*I<B*]<B*_<5+$;j+1;?+%;**g:D*u:u+T;j+h<8+c<a+Q<~+2=-*[=-(H<E(H<E(r<B(r;!(P;W(w<0)-<C)Y<C)}<2)w;s)r;[)n;4)a;#)B;3)$=x(H=x+d>a+d>a+1>d+1?#+Y?R+h?m+f?m+$?_+&?K+)>v*r>c*C>c(HAk(B@x(U@E)0@3*%@E*x@w+SAf+hBN+WC%+%C9**C9)p@z)pA4)3Al(zB7)(BO)EC4)7Bd(X@z*DBP*DB;*yAg+0A3*xEt*UEt)xCv)xCv*UFh(HFh,mG^,mI1*FIH)yIc)CI`)~I_*PI_,mJK,mJK(HIU(HH3*XG|*zGh+BGO+pGS+,GU*YGU(HLh(BKu(UKB)0K1*%KB*xKt+SLd+hML+WM!+%N6**N6)pKw)pL2)3Li(zM5)(ML)EN1)7Ma(XKw*DMM*DM9*yLd+0L0*xNs(HNs+dO^+dO^(HO:,3Ny,>Nm,YNy,uO:-#OW,uOd,YOW,>Q7,mQ7(HPL(HPL,m#$###/#$#/#.#-#,#+#-#+#*#*#)#(#&#%#$#&#$#.#&#.#-#-#*#(#-#(#&#3#B#F#C#B#3#3#2#1#3#1#0#0#A#@#0#@#?#0#?#>#0#>#=#0#=#<#;#:#9#9#8#7#9#7#6#6#5#4#6#4#3#6#3#F#6#F#E#6#E#D#3#0#<#3#<#;#3#;#9#9#6#D#9#D#C#9#C#3#J#j#i#h#g#f#h#f#e#k#j#J#k#J#I#k#I#H#k#H#G#k#G#a#_#^#]#_#]#[#_#[#Z#_#Z#Y#Y#X#W#Y#W#V#Y#V#U#U#T#S#U#S#R#N#M#L#N#L#K#N#K#J#N#J#i#N#i#h#N#h#e#b#k#a#b#a#`#b#`#_#Y#U#R#Y#R#Q#Y#Q#P#Y#P#O#O#N#e#c#b#_#_#Y#O#_#O#e#_#e#d#_#d#c#m#l#o#m#o#n#q#p$&$&$%$$$&$$$#$##!#~$##~#}#}#|#{#}#{#z#z#y#x#z#x#w#z#w#v#z#v#u#z#u#t#z#t#s#r#q$&#r$&$##r$##}#}#z#s#}#s#r$3$2$1$3$1$0$3$0$/$3$/$.$-$,$+$-$+$*$-$*$)$-$)$($-$($6$-$6$5$4$3$.$.$-$5$.$5$4$8$7$K$8$K$J$J$I$H$J$H$G$A$@$?$A$?$>$A$>$=$A$=$<$<$;$:$<$:$9$<$9$8$8$J$G$8$G$F$8$F$E$8$E$D$B$A$<$<$8$D$<$D$C$<$C$B$O$o$n$m$l$k$m$k$j$p$o$O$p$O$N$p$N$M$p$M$L$p$L$f$d$c$b$d$b$a$d$a$`$d$`$_$_$^$]$_$]$[$_$[$Z$Z$Y$X$Z$X$W$S$R$Q$S$Q$P$S$P$O$S$O$n$S$n$m$S$m$j$g$p$f$g$f$e$g$e$d$_$Z$W$_$W$V$_$V$U$_$U$T$T$S$j$h$g$d$d$_$T$d$T$j$d$j$i$d$i$h$r$q$~$r$~$}$r$}$|$z$y$x$z$x$w$z$w$v$z$v$u$z$u$t$t$s$r$t$r$|$t$|${$t${$z%%%5%9%6%5%%%%%$%#%%%#$!$!%4%3$!%3%2$!%2%1$!%1%0$!%0%/%.%-%,%,%+%*%,%*%)%)%(%&%)%&%%%)%%%9%)%9%8%)%8%7%%$!%/%%%/%.%%%.%,%,%)%7%,%7%6%,%6%%%;%:%=%;%=%<%?%>%P%?%P%O%?%O%N%?%N%M%M%L%K%M%K%J%M%J%I%M%I%H%H%G%F%H%F%E%H%E%D%H%D%C%C%B%A%C%A%@%C%@%?%C%?%M%C%M%H%T%d%h%e%d%T%T%S%R%T%R%Q%Q%c%b%Q%b%a%Q%a%`%Q%`%_%Q%_%^%]%[%Z%Z%Y%X%Z%X%W%W%V%U%W%U%T%W%T%h%W%h%g%W%g%f%T%Q%^%T%^%]%T%]%Z%Z%W%f%Z%f%e%Z%e%T%j%i%l%j%l%k%n%m%t%n%t%s%n%s%r%n%r%q%n%q%p%n%p%o%v%u%x%v%x%w'];
const ADDR: Line = [11.317, '&<$d(C#o(Q#8(z##)X#/*+#N*O#{*b#{*d#F+(#2+b#D,=#w,d$d,r%O,d&%,=&8+b&#+(%K*d%K*b%x*O&;*+&G)X&3(z%W(Q$d)#%9)5%L)`%9*/$d*@$1*/#z)`$1)5$d*~%2+1%C+X%2,#$d,3$8,#$&+X$8+1(%(H(%)()Y*R*&+$*6+Q*#+|)S,0)%+{(r+L&~+L(4,5(g,c)T,r*C,c*u,8+*+V*~+**_*T)z)p)=)3)=)0+0)0+0(H-b,m-b(H,k(H,k,#,h,#+h+>+h,.,e,m1R(B0:(d/i)j0^)j0v)<1Q),2+):2?)`2-*#1U*71)*B04*j/t+T0+,80b,c1S,r2E,c2z,831+U2=+U2(+{1R,,0~+{0m+Y1#+81Q+&1v*z2W*c3&*=36)`2j(d4N(C4-(P3|(r4-)74N)D4p)74}(r4p(P7?(H7?,m8@,m9d*X9|*,::)Q:7*1:5*c:5,m;.,m;.(H:-(H8q*J8]*n8I+683+c86*{88*J88(H=F(B<R(U;{)/;i*%;{*y<Q+S=B+h>.+V>b+#>u**>u)o<^)o<r)7=G)#=m)->%)G>p):>B(Y<^*F>%*F=p*u=C+*<q*t?P(H?P+d@E+d@E(H?y,/?Y,;?L,Y?Y,w?y-&@<,w@J,Y@<,;B#,mB#(HA/(HA/,mEp(BDV(dD*)jDz)jE7)<Eo),FH):F])`FI*#Es*7EF*BDQ*jD4+TDH,8D~,cEq,rFc,cG;,8GN+UFY+UFE+{Ep,,E>+{E-+YEA+8En+&F6*zFt*cGC*=GS)`G*(dIl+dIl+%I3+%I3)EIN))I[)*Ii),It(KIY(EI?(DHU(ZH=)>H=+%Gp+%Gp+dH=+dH=,PI3,PI3+dJD(HJD+dK7+dK7+/K;+/KV+YL(+hLB+eLB*yL2*{K{*}KL*kK:*=K:(HN@(BML(ULu)/Lc*%Lu*yMK+SN<+hO(+VO[+#Oo**Oo)oMV)oMl)7NA)#Ng)-N|)GOj):O<(YMW*FN|*FNi*uN=+*Mk*tQw(BQ&(UPO)/P=*%PO*yQ%+SQs+hR`+VS6+#SI**SI)oQ2)oQF)7Qy)#RA)-RW)GSE):Rs(YQ3*FRW*FRD*uQt+*QF*tU`+dU`+%U&+%U&)EUC))UO)*U]),Ui(KUM(EU4(DTJ(ZT2)>T2+%Sd+%Sd+dT2+dT2,PU&,PU&+d#-#J#I#-#I#H#K#J#-#K#-#,#K#,#+#K#+#*#*#)#(#*#(#&#*#&#B#*#B#A#*#A#@#*#@#?#C#B#&#C#&#%#C#%#$#C#$###C###;#;#:#9#;#9#8#;#8#7#;#7#6#5#4#3#5#3#2#5#2#1#1#0#/#1#/#.#1#.#-#1#-#H#1#H#G#1#G#F#D#K#*#D#*#?#<#C#;#5#1#F#5#F#E#5#E#D#5#D#?#=#<#;#6#5#?#6#?#>#>#=#;#>#;#6#M#L#c#M#c#b#M#b#a#M#a#`#M#`#_#M#_#^#M#^#]#M#]#[#[#Z#Y#[#Y#X#[#X#W#W#V#U#W#U#T#W#T#S#W#S#R#W#R#Q#N#M#[#[#W#Q#[#Q#P#[#P#O#[#O#N#e#d#k#k#j#i#k#i#h#k#h#g#g#f#e#g#e#k#m#l$.$.$-$,$.$,$+$.$+$*$##!#~$##~#}$##}#|$##|#{$##{#z#z#y#x#z#x#w#w#v#u#w#u#t#p#o#n#p#n#m#p#m$.$$$##z#q#p$.$%$$#z$%#z#w#r#q$.$&$%#w#s#r$.#s$.$*$($&#w$(#w#t#t#s$*#t$*$)#t$)$($0$/$6$0$6$5$0$5$4$0$4$3$0$3$2$0$2$1$8$7$I$8$I$H$8$H$G$8$G$F$F$E$D$F$D$C$F$C$B$F$B$A$A$@$?$A$?$>$A$>$=$A$=$<$<$;$:$<$:$9$<$9$8$<$8$F$<$F$A$M$]$a$^$]$M$M$L$K$M$K$J$J$[$Z$J$Z$Y$J$Y$X$J$X$W$J$W$V$U$T$S$S$R$Q$S$Q$P$P$O$N$P$N$M$P$M$a$P$a$`$P$`$_$M$J$V$M$V$U$M$U$S$S$P$_$S$_$^$S$^$M$c$b$e$c$e$d$g$f$m$g$m$l$g$l$k$g$k$j$g$j$i$g$i$h$o$n$q$o$q$p$s$r%4%4%3%2%4%2%1%4%1%0%*%)%(%*%(%&%*%&%%%*%%%$%*%$%#%#$!$~%#$~$}$}$|${$}${$z$v$u$t$v$t$s$v$s%4%+%*%#$w$v%4%,%+%#%,%#$}$x$w%4%-%,$}$y$x%4$y%4%0%.%-$}%.$}$z$z$y%0$z%0%/$z%/%.%6%5%G%G%F%E%G%E%D%D%C%B%D%B%A%A%@%?%A%?%>%A%>%=%=%<%;%=%;%:%=%:%9%=%9%8%7%6%G%7%G%D%7%D%A%A%=%8%A%8%7%I%H%U%I%U%T%I%T%S%Q%P%O%Q%O%N%Q%N%M%Q%M%L%Q%L%K%K%J%I%K%I%S%K%S%R%K%R%Q%Y%i%m%j%i%Y%Y%X%W%Y%W%V%V%h%g%V%g%f%V%f%e%V%e%d%V%d%c%b%a%`%`%_%^%`%^%]%]%[%Z%]%Z%Y%]%Y%m%]%m%l%]%l%k%Y%V%c%Y%c%b%Y%b%`%`%]%k%`%k%j%`%j%Y%q&#&(&$&#%q%q%p%o%q%o%n%n%!%~%n%~%}%n%}%|%n%|%{%n%{%z%y%x%w%w%v%u%w%u%t%t%s%r%t%r%q%t%q&(%t&(&&%t&&&%%q%n%z%q%z%y%q%y%w%w%t&%%w&%&$%w&$%q&*&)&;&;&:&9&;&9&8&8&7&6&8&6&5&5&4&3&5&3&2&5&2&1&1&0&/&1&/&.&1&.&-&1&-&,&+&*&;&+&;&8&+&8&5&5&1&,&5&,&+'];
const HEART_X = 3.588;

const STONE = P(0xd2c6a8, SURF.dressed), GRAY = P(0x77736e), GRAYD = P(0x5c5956), RED = P(0xc42c40), ROOF = P(0x55514f, SURF.shingle), DARK = P(0x3e3a38);
const WHITE = P(0xf8f8f6), ALU = P(0xcfc6b2), WALK = P(0xc4bfb5, SURF.concrete), BASE = P(0xb2a68c, SURF.block_split), NAVY = P(0x0c2f6e), GREEN = P(0x1f7a30), HEART = P(0xc8102e);

const gy = (k: MassSite, e: Edge, s: number, o = 0.3) => { const [x, , z] = at(e, s, 0, o); return k.groundY(x, z); };
const flat = (k: MassSite, e: Edge, pts: [number, number][], o: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function between(len: number, gaps: number[][]) {
  const out: [number, number][] = [];
  let s = 0;
  for (const [a, b] of [...gaps, [len, len]].sort((p, q) => p[0] - q[0])) { if (a - s > 0.1) out.push([s, a]); s = Math.max(s, b); }
  return out;
}

function base(k: MassSite, e: Edge, h: number, gaps: number[][]) {
  const y = k.mass.y0;
  k.m.paint(BASE);
  for (const [a, b] of between(e.len, gaps)) {
    if (k.lod === 2) k.m.wall(e, a, b, y - 0.6, y + h, a, 0, 0.04);
    else k.m.relief(e, a, b, y - 0.6, y + h, 0.05, k.lod > 0);
  }
}

function opening(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, wall: Surf) {
  reveal(k, e, c, y, w, h, 0.1, 0.05, wall);
  k.m.paint(STONE).relief(e, c - w / 2 - 0.06, c + w / 2 + 0.06, y - 0.1, y, 0.1);
}

function sconce(k: MassSite, e: Edge, c: number, y: number, o: number) {
  k.m.paint(P(0x6c6e70)).ebox(e, c - 0.08, c + 0.08, y - 0.28, y + 0.28, o, o + 0.05);
  k.m.paint(LAMP).ebox(e, c - 0.055, c + 0.055, y - 0.25, y + 0.25, o + 0.05, o + 0.11);
}

function pier(k: MassSite, e: Edge, c: number, wall: Surf, lit: boolean) {
  const y = k.mass.y0, a = Math.max(0, c - 0.48), b = Math.min(e.len, c + 0.48), mid = (a + b) / 2;
  k.m.paint(wall).relief(e, a, b, y - 0.6, k.top - 0.2, 0.12);
  if (k.lod) return;
  k.m.paint(STONE).ebox(e, mid - 0.13, mid + 0.13, y + 3.95, y + 4.21, 0.12, 0.15);
  if (lit) sconce(k, e, mid, y + 2.75, 0.12);
}

function spout(k: MassSite, e: Edge, c: number) {
  const y = k.mass.y0;
  k.m.paint(DARK).ebox(e, c - 0.06, c + 0.06, y - 0.4, k.top - 0.15, 0.06, 0.16, 3);
  if (!k.lod) k.m.ebox(e, c - 0.14, c + 0.14, k.top - 0.45, k.top - 0.15, 0, 0.22);
}

const DEPTH = 2.2, HALF = 2.1, EAVE = 3.0, RISE = 1.35;

function posts(k: MassSite, e: Edge, c: number, wall: Surf) {
  const y = k.mass.y0;
  for (const d of [-1, 1]) {
    const s = c + d * HALF, o = DEPTH - 0.3;
    k.m.paint(wall).ebox(e, s - 0.27, s + 0.27, y - 0.5, y + EAVE, o - 0.27, o + 0.27, 3);
    if (k.col || k.lod === 2) continue;
    k.m.paint(STONE).ebox(e, s - 0.32, s + 0.32, y + EAVE - 0.28, y + EAVE, o - 0.32, o + 0.32);
    if (k.lod) continue;
    k.m.paint(BASE).ebox(e, s - 0.3, s + 0.3, y - 0.5, y + 0.6, o - 0.3, o + 0.3, 1);
    sconce(k, e, s, y + 2.25, o + 0.27);
  }
}

function rake(k: MassSite, e: Edge, c: number, s0: number, h0: number, s1: number, h1: number, t: number, o0: number, o1: number) {
  const Q = (s: number, h: number, o: number): P3 => at(e, c + s, h, o), m = k.m, d = Math.sign(s0 - s1);
  m.faceTo([Q(s0, h0 - t, o1), Q(s1, h1 - t, o1), Q(s1, h1, o1), Q(s0, h0, o1)], e.nx, 0, e.nz);
  m.faceTo([Q(s0, h0 - t, o0), Q(s1, h1 - t, o0), Q(s1, h1 - t, o1), Q(s0, h0 - t, o1)], -e.tx * d, -1.5, -e.tz * d);
  m.faceTo([Q(s0, h0, o0), Q(s1, h1, o0), Q(s1, h1, o1), Q(s0, h0, o1)], e.tx * d, 1.5, e.tz * d);
}

function porch(k: MassSite, e: Edge, c: number, wall: Surf) {
  const m = k.m, y = k.mass.y0, y0 = y + EAVE, y1 = y0 + RISE, W = HALF + 0.6, F = DEPTH + 0.2, G = DEPTH - 0.25;
  const Q = (s: number, h: number, o: number): P3 => at(e, c + s, h, o);
  posts(k, e, c, wall);
  for (const d of [-1, 1]) {
    m.paint(ROOF).faceTo([Q(d * W, y0 + 0.1, 0), Q(d * W, y0 + 0.1, F), Q(0, y1 + 0.1, F), Q(0, y1 + 0.1, 0)], e.tx * d, 1.5, e.tz * d);
    m.paint(GRAYD).faceTo([Q(d * W, y0 - 0.22, 0), Q(d * W, y0 - 0.22, F), Q(0, y1 - 0.22, F), Q(0, y1 - 0.22, 0)], -e.tx * d, -1.5, -e.tz * d);
    m.paint(GRAY).faceTo([Q(d * W, y0 - 0.22, 0), Q(d * W, y0 - 0.22, F), Q(d * W, y0 + 0.1, F), Q(d * W, y0 + 0.1, 0)], e.tx * d, 0, e.tz * d);
    rake(k, e, c, d * W, y0 + 0.12, 0, y1 + 0.12, 0.4, F - 0.1, F + 0.03);
    if (!k.lod) { m.paint(GRAYD); rake(k, e, c, d * W, y0 - 0.08, 0, y1 - 0.08, 0.05, F + 0.03, F + 0.05); }
  }
  const g = HALF + 0.25, slope = RISE / W, under = (s: number) => y1 - 0.2 - Math.abs(s) * slope, foot = y0 + 0.1;
  m.paint(P(shade(wall.c, 0.85), wall.s)).faceTo([Q(-g, foot, G - 0.1), Q(g, foot, G - 0.1), Q(g, under(g), G - 0.1), Q(0, under(0), G - 0.1), Q(-g, under(g), G - 0.1)], e.nx, 0, e.nz);
  m.paint(RED);
  m.ebox(e, c - g, c + g, y0 - 0.04, y0 + 0.24, G - 0.2, G + 0.14);
  for (const d of [-1, 1]) {
    m.ebox(e, c + d * HALF - 0.14, c + d * HALF + 0.14, y0 - 0.04, y0 + 0.24, 0, G - 0.2);
    rake(k, e, c, d * g, under(g), 0, under(0), 0.26, G - 0.1, G + 0.1);
  }
  m.ebox(e, c - 0.11, c + 0.11, y0 + 0.24, under(0) - 0.1, G - 0.1, G + 0.08, 3);
  if (k.lod === 2) return;
  for (const d of [-1, 1]) glaze(k, e, c + d * 1.38, y + 0.3, 0.62, 2.15, 0.1, ALU.c);
  for (const [a, b] of [[-1.72, -1.02], [-1.02, 0], [0, 1.02], [1.02, 1.72]]) m.paint(P(0x39434c, SURF.glass)).wall(e, c + a, c + b, y + 2.58, y + 2.94, 0, 0, 0.14);
  m.paint(ALU).relief(e, c - 0.04, c + 0.04, y + 2.58, y + 2.94, 0.17);
  m.paint(ALU);
  for (const s of [-1.72, -1.02, 1.02, 1.72]) m.relief(e, c + s - 0.06, c + s + 0.06, y, y + 3.0, 0.17);
  m.relief(e, c - 1.78, c + 1.78, y + 2.45, y + 2.58, 0.18);
  m.relief(e, c - 1.78, c + 1.78, y + 2.94, y + 3.02, 0.18);
  for (const d of [-1, 1]) m.relief(e, c + d * 1.38 - 0.34, c + d * 1.38 + 0.34, y, y + 0.3, 0.16);
  const fl = Math.max(y, gy(k, e, c, 0.3));
  for (const d of [-1, 1]) {
    const a = c + (d < 0 ? -0.92 : 0.01), b = a + 0.91;
    m.relief(e, a, a + 0.11, fl, y + 2.45, 0.16); m.relief(e, b - 0.11, b, fl, y + 2.45, 0.16);
    m.relief(e, a + 0.11, b - 0.11, y + 2.33, y + 2.45, 0.16); m.relief(e, a + 0.11, b - 0.11, fl, fl + 0.16, 0.16);
    if (!k.lod) {
      m.paint(P(0x2a2a2a)).ebox(e, c + d * 0.07 - 0.015, c + d * 0.07 + 0.015, fl + 0.9, fl + 1.2, 0.16, 0.22);
      m.paint(WHITE); letters(k, e, NAME_FAR, c + d * 0.465, fl + 1.42, 0.085, 0.17); m.paint(ALU);
    }
  }
  m.paint(WALK);
  const G0 = (s: number, o: number): P3 => at(e, c + s, gy(k, e, c + s, o) + 0.03, o);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const a = -HALF + (i * HALF) / 2, b = a + HALF / 2, p = (j * DEPTH) / 3, q = p + DEPTH / 3;
    m.faceTo([G0(a, p), G0(b, p), G0(b, q), G0(a, q)], 0, 1, 0);
  }
  if (k.lod) return;
  m.paint(WHITE); letters(k, e, ADDR, c, y0 + 0.04, 0.13, G + 0.15);
  for (const d of [-1, 1]) m.paint(ALU).relief(e, c + d * 1.38 - 0.32, c + d * 1.38 + 0.32, y + 1.05, y + 1.13, 0.15);
}

function logo(k: MassSite, e: Edge, c: number, y: number) {
  const m = k.m, w = 3.2, h = 1.36, o = 0.1;
  const lit = (p: Surf) => m.paint(P(p.c, SURF.lamp), -6400);
  m.paint(WHITE);
  if (k.lod === 2) { m.wall(e, c - w / 2, c + w / 2, y, y + h, 0, 0, o); m.paint(NAVY).wall(e, c - 1.5, c + 1.5, y + 0.65, y + 1.1, 0, 0, o + 0.02); return; }
  m.relief(e, c - w / 2, c + w / 2, y, y + h, o - 0.01);
  lit(WHITE).wall(e, c - w / 2, c + w / 2, y, y + h, 0, 0, o);
  const cap = 2.9 / NAME[0], by = y + 0.58;
  lit(NAVY); letters(k, e, k.lod ? NAME_FAR : NAME, c, by, cap, o + 0.012);
  lit(GREEN); letters(k, e, k.lod ? SUB_FAR : SUB, c, y + 0.15, 2.75 / SUB[0], o + 0.012);
  const hx = c + (HEART_X - NAME[0] / 2) * cap, hy = by + cap * 0.98, r = 0.085;
  lit(HEART);
  flat(k, e, [[hx, hy - r * 1.1], [hx + r, hy], [hx + r, hy + r * 0.6], [hx + r * 0.5, hy + r], [hx, hy + r * 0.6]], o + 0.014);
  flat(k, e, [[hx, hy - r * 1.1], [hx - r, hy], [hx - r, hy + r * 0.6], [hx - r * 0.5, hy + r], [hx, hy + r * 0.6]], o + 0.014);
}

const WEST_PIERS = [139.5, 150.2, 156.0, 162.0, 172.4];
const EAST_PIERS = [143.2, 148.2, 151.6, 172.2];

export default {
  id: 'osm:way/593415958',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2015 };
  },
  collide(k) {
    const door = k.doors.find((o) => o.main);
    if (k.index !== 0 || !door) return;
    posts(k, door.wall.e, door.s, door.wall.style.wall);
  },
  draw(k) {
    const door = k.doors.find((o) => o.main);
    if (k.index !== 0 || !door) return;
    const e = door.wall.e, wall = door.wall.style.wall, y = k.mass.y0, Z = (z: number) => S(e, -1414.4, z);
    porch(k, e, door.s, wall);
    logo(k, e, Z(170.1), y + 3.5);
    base(k, e, 1.05, [[door.s - 1.78, door.s + 1.78]]);
    const east = facing(k, 1, 0);
    if (east) {
      const E = (z: number) => S(east.e, -1394.9, z), ew = east.style.wall;
      backing(k, east);
      base(k, east.e, 1.25, east.taken.map(([a, b]) => [a, b]));
      if (k.lod < 2) {
        for (const z of EAST_PIERS) pier(k, east.e, E(z), ew, true);
        spout(k, east.e, E(148.85));
      }
    }
    if (k.lod === 2) return;
    backing(k, door.wall);
    for (const z of WEST_PIERS) pier(k, e, Z(z), wall, false);
    if (k.lod) return;
    for (const w of [door.wall, east]) if (w) eachWindow(w, (c, b, wd, h) => opening(k, w.e, c, b, wd, h, w.style.wall));
    for (const z of [142.7, 167.75]) spout(k, e, Z(z));
  },
} satisfies Site;
