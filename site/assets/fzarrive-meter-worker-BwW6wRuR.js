(function(){Object.freeze({subject:`she`,object:`her`,possessive:`her`,possessiveAlone:`hers`,reflexive:`herself`,title:`Ms.`,person:`woman`,address:`ma'am`}),Object.freeze({subject:`he`,object:`him`,possessive:`his`,possessiveAlone:`his`,reflexive:`himself`,title:`Mr.`,person:`man`,address:`sir`});let e=`Doughlores Velvet`,t=`Brick Duke Spike`,n=`Dash Dex Kota Vance Biscuit`,r=e=>e.split(/\s+/).filter(Boolean),i=e=>e.normalize(`NFD`).replace(/[\u0300-\u036f]/g,``).toLowerCase().replace(/[^a-z]/g,``),a=[...new Set(r(`Akira Alex Alexis Amari Anh Ari Ash Avery Ayo
Bailey Bao Blair Bo
Cameron Casey Charlie Chris
Dana Dani Dara Dayo Deniz Devin Dominique Drew
Eden Ellis Emery
Finley Frankie
Haru Hikari Hollis
Inti
Jamie Jayden Jessie Jiwoo Jo Jordan Jules Jun
Kai Kalani Kamari Kavi Kendall Kiran Kit Kris
Lane Lee Leslie Lian
Mackenzie Marley Mika Milan Morgan
Nalu Nima Noa Noel Noor Nuru
Parker Pat Pip
Quinn
Reese Remy Ren Riley Robin Rory Rowan
Sage Sam Sasha Shay Sidney Sky Skyler Sol Sora
Tatum Tavi Taylor Tendai Tenzin Toni
Wei Wren
Yael Yuki
Zip Blake Dee Devon Dez Dusty Harper Jess Lou Marlo Mo Ollie Sal Skye Wen ${n}`))],o=new Set(a.map(i)),s=e=>[...new Map(r(e).filter(e=>!o.has(i(e))).map(e=>[i(e),e])).values()],c=s(`Abby Abigail Ada Adele Adriana Agnes Aisha Alana Alice Alicia Alma Alyssa Ama Amanda Amara Amber Amelia Amina Amy Ana Andrea Angela Anika Anita Anna Annie Anouk Aria Audrey Ava
Barbara Bea Beatrice Becca Bella Beth Betty Bianca Bonnie Brenda Brianna Brooke
Camila Carla Carmen Carol Caroline Cassandra Catalina Catherine Cecilia Celia Charlotte Chloe Christina Claire Clara Claudia Cleo Cora
Daisy Daniela Daphne Daria Dawn Deborah Deja Delia Denise Diana Dina Divya Dolores Donna Dora Dorothy
Edith Eileen Elena Elif Elise Eliza Elizabeth Ella Ellie Eloise Elsa Emily Emma Erica Erin Esme Esther Eva Evelyn
Farah Fatima Fiona Florence Fran Freya
Gabriela Gemma Georgia Gina Gloria Grace Greta Gwen
Hailey Hana Hannah Harriet Hazel Heather Helen Helena Holly
Ida Imani Imogen Ines Ingrid Irene Iris Isabel Isabella Isha Ivy
Jade Jasmine Janet Jane Janie Jennifer Jessica Jill Joan Joanna Josephine Joy Joyce Judith Julia June Junie
Karen Kate Katherine Katie Kavya Kayla Keisha Kelly Kim Kimberly Kira
Laila Laura Lauren Layla Leah Leilani Lena Lila Lily Linda Linh Lisa Lola Lorraine Louise Lucia Lucía Lucy Luna Lydia
Mabel Madeleine Maggie Maisie Malaya Mara Margaret Maria Marisol Marta Martha Mary Maya Megan Mei Melissa Mia Michelle Mila Millie Mina Miriam Molly Monica
Nadia Nancy Naomi Natalie Nia Nicole Nina Nora
Odalys Olive Olivia Opal
Paloma Pam Patricia Paula Pearl Penny Phoebe Polly Priya
Rachel Rebecca Regina Rita Roberta Rosa Rosalind Rose Rosie Ruby Ruth
Sadie Sally Samantha Sandra Sanjana Sara Sarah Seoyeon Sharon Sheila Shirin Sofia Sonia Sophia Sophie Stella Sue Sunita Susan Sylvia
Tala Talia Tamara Tara Teresa Tess Thea Tina Trisha
Uma Ursula
Valentina Vanessa Vera Veronica Victoria Violet Vivian
Wanda Wendy Whitney Willow
Ximena
Yasmin Yolanda Yvonne
Zara Zoe Zuri Aiyana Ann Bessie Bev Bree Brittany Deb Doris Dot Dottie Fern Fernanda Geraldine Ifeoma Juliet Juniper Kavita Keiko Kendra Luz Madison Maren Marge Nell Odessa Odette Odile Ophelia Renata Tamsin Tasha Tessa Trixie Viola ${e}`),l=s(`Aaron Abe Adam Adrian Ahmed Aiden Alan Albert Alec Alejandro Alfred Ali Amir Andre Andrew Andy Anthony Arjun Arthur Austin
Ben Benjamin Bernard Bill Bob Bobby Brad Bradley Bram Brandon Brian Bruce
Caleb Callum Carlos Carl Charles Chidi Christopher Clarence Clark Cody Cole Colin Connor Craig Cyrus
Dale Dan Daniel Darius David Dean Dennis Derek Desmond Dev Diego Dominic Don Doug Dylan
Earl Ed Eddie Edgar Eduardo Eli Elias Elliot Eero Eric Ethan Eugene Evan Ezra
Faris Felix Fernando Frank Fred
Gabe Gabriel Gael Gary Gavin George Gerald Glen Gordon Grant Greg Gus
Hal Hank Harold Harry Hector Henry Hiro Hugo
Ian Isaac Ivan Ivo Imran
Jabari Jack Jacob Jake Jamal James Jason Javier Jay Jeff Jeremy Jerome Jerry Jesse Jim Joe Joel John Jonah Jonathan Jorge Jose Joseph Josh Juan Julian
Karl Keith Ken Kevin Khoa Kofi Kwame Kyle
Larry Leo Leon Lewis Liam Logan Louis Lucas Luke Luis Luca
Makoa Malcolm Marco Marcus Mark Martin Mateo Matt Matthew Max Michael Miguel Mike Miles Milo Minjun Mitchell
Nate Nathan Ned Neel Neil Nick Nico Noah Norman
Oliver Omar Oscar Otis Owen
Pablo Patrick Paul Pedro Pete Peter Phil
Rafael Ralph Rami Ray Ravi Raymond Reggie Richard Rob Robert Roger Rohan Ron Roy Russell Ryan
Samir Sami Samuel Sanjay Scott Sean Seth Shane Shawn Simon Soren Stan Steve Steven
Tariq Ted Terrence Theo Thomas Thiago Tim Toby Tom Tomasz Tony Travis Trevor Troy Tyler
Umar
Victor Vince Vincent
Walt Walter Wayne Wes Will William Wyatt
Xavier
Yusuf
Zach Zane Abraham Arlo Barnaby Basil Benny Brayden Brett Chad Chip Clint Cornelius Dave Edward Everett Gordy Hamlet Ike Jimmy Joaquín Kenji Kip Lalit Lorado Malik Marv Mikko Otto Ozzie Philip Rafa Reginald Rocco Romeo Ruben Silas Sven Teddy Teo Trent Vic Wally ${t}`);new Map([...c.map(e=>[i(e),`female`]),...l.map(e=>[i(e),`male`]),...a.map(e=>[i(e),`unisex`])]);let u=new Set(r(`${e} ${t} ${n}`).map(i)),d=e=>e.filter(e=>!u.has(i(e)));d(c),d(l),d(a);let f=r(`Adams Baker Brooks Carter Chen Cruz Diaz Ellis Fischer Garcia Gomez Hall Hayes Hughes Ito Jensen Khan Kim Kowalski Lee Lopez
Martin Mensah Miller Nguyen Novak Ortiz Patel Park Reed Reyes Rivera Rossi Shah Silva Singh Smith Torres Tran Walsh Ward Wilson Wright Young`);new Set([...f,...r(`Allen Clark Dean Elliot Grant James Lewis Marshall Mitchell Parker Taylor Thomas Vincent Washington`)].map(i)),new Set(r(`dr doctor prof professor coach officer captain capt sgt sarge sergeant detective det chief nurse chef agent deputy lieutenant lt inspector
  marshal marshall dean director manager foreman president chancellor mayor judge commissioner commander colonel general admiral corporal trooper ranger warden
  ta ra tutor teacher instructor trainer referee librarian clerk cashier barista bartender server cook baker driver courier guide host guard medic paramedic emt firefighter
  mechanic valet porter janitor custodian landlord neighbor neighbour roommate classmate student alum
  crew head lead assistant associate vice acting former retired visiting guest grand
  the old big little lil young sleepy nosy clipboard megaphone copycat grainger classic`)),new Set(r(`dr doctor prof professor coach officer sgt sarge sergeant detective det chief deputy lieutenant lt inspector dean chancellor mayor judge commissioner commander colonel general admiral corporal trooper`)),new Set(r(`guide buddy kid member driver rider courier thief jogger runner student teacher assistant manager worker clerk cashier barista bartender server cook chef baker
  guard medic nurse doctor officer cop coach professor tutor librarian mechanic valet porter janitor custodian landlord neighbor neighbour roommate classmate alum graduate grad freshman sophomore senior
  host guest fan superfan stranger bystander witness suspect victim helper mentor friend partner rival opponent player athlete skater dancer singer drummer musician artist actor critic judge scout raider prankster bandit
  captain chief leader lead boss owner tenant resident parent tourist visitor commuter customer client passenger pedestrian walker seller buyer mover tech technician coder major
  street st avenue ave road rd drive dr boulevard blvd lane ln way court ct place pl park square circle terrace trail bridge underpass overpass ramp
  hall house building center centre library museum theater theatre auditorium stadium arena field gym pool lab laboratory office station stop terminal
  shop store market cafe coffee bar grill pub tavern restaurant diner pizza bakery kitchen food truck auto garage motors works bank church chapel
  mater statue sculpture memorial fountain monument tower club society team crew group squad band union association council league fair party weekend week
  kit box bag ball car van bus bike scooter grey gray blue green red white black pink orange purple yellow light lights stand table desk room
  of and the in on at for to with from as admin administration brewery burritos tacos tours marvels chips suv pickup hauling`));let p=(e,t)=>Object.fromEntries(t.split(/\s+/).filter(Boolean).map(t=>[t,e]));({...p(`female`,`wcs wcs_stand swe wie women_in_computing women_in_engineering acm_w girls_rock girls_next_door illini_moms mothers_association
    sorority sorority_member sorority_sister panhellenic womens_team softball field_hockey illini_volleyball illini_soccer
    alpha_chi_omega alpha_delta_pi alpha_epsilon_phi alpha_gamma_delta alpha_kappa_alpha alpha_omicron_pi alpha_omega_epsilon alpha_phi alpha_xi_delta
    chi_omega delta_delta_delta delta_gamma delta_zeta gamma_phi_beta kappa_alpha_theta kappa_delta kappa_kappa_gamma phi_mu phi_sigma_sigma pi_beta_phi
    sigma_delta_tau sigma_kappa theta_phi_alpha zeta_tau_alpha four_h_house presby_hall busey_hall evans_hall busey_evans stratford_house
    bridal_suite convent lactation_room bride bridesmaid maid_of_honor mother mom sister daughter wife girlfriend aunt grandma grandmother niece granddaughter widow
    queen princess duchess lady waitress maid house_mother housemother goddess alumna`),...p(`male`,`fraternity fraternity_member fraternity_brother ifc other_guys illini_dads dads_association
    mens_team football baseball illini_wrestling illini_hockey quarterback linebacker
    acacia alpha_delta_phi alpha_epsilon_pi alpha_gamma_rho alpha_sigma_phi alpha_tau_omega beta_sigma_psi beta_theta_pi chi_psi delta_chi delta_kappa_epsilon
    delta_tau_delta delta_upsilon farmhouse farm_house kappa_sigma phi_delta_theta phi_gamma_delta phi_kappa_psi phi_kappa_sigma phi_kappa_tau phi_kappa_theta
    phi_sigma_kappa pi_kappa_alpha pi_kappa_phi psi_upsilon sigma_alpha_epsilon sigma_alpha_mu sigma_chi sigma_nu sigma_phi_epsilon
    tau_kappa_epsilon theta_xi triangle_fraternity zeta_beta_tau zeta_psi nabor_house koinonia koinonia_house
    grooms_room rectory groom groomsman best_man father dad brother son husband boyfriend uncle grandpa grandfather nephew grandson
    king prince baron gentleman weatherman postman`)});let m=`(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)`;RegExp(`(?<!\\b${m} )\\b(alpha (chi omega|delta pi|epsilon phi|gamma delta|kappa alpha|kappa delta phi|omicron pi|omega epsilon|phi(?! (alpha|omega|sigma|delta))|sigma alpha|xi delta|delta chi)|chi omega|delta (delta delta|gamma|zeta|sigma theta|phi epsilon|phi omega|phi lambda)|gamma (phi beta|rho lambda)|kappa (alpha theta|delta(?! (rho|pi))|kappa gamma|delta chi|phi lambda)|phi (mu(?! alpha)|sigma sigma|sigma rho)|pi beta phi|sigma (delta tau|kappa|gamma rho|lambda gamma|lambda upsilon|psi zeta)|zeta (tau alpha|phi beta|sigma chi)|theta (phi alpha|nu xi)|sigma alpha iota|lambda theta alpha|omega phi beta|kappa phi(?! ${m})|tri ?delt|4-?h house|presby hall|busey hall|evans hall|evans living room|busey evans|stratford house)\\b`),RegExp(`(?<!\\b${m} )\\b${m} ${m}\\b(?! chapter)|\\b(acacia|farm ?house|triangle fraternity|nabor house|koinonia|zbt|frat|frats|fraternity|fraternities|fraternity member)\\b`);let h=2**31-1,g,_=!1,v=null,y=0,b=/* @__PURE__ */ new Set;function x(e){e.id=setTimeout(()=>{e.id=void 0,S(),v===null&&(b.delete(e),e.fn())},Math.min(h,Math.max(0,e.due-D())))}function S(){let e=typeof document>`u`?void 0:document;e!==g&&(E(g,`removeEventListener`),g=e,_=!1,E(g,`addEventListener`));let t=_||!!g?.hidden,n=performance.now();if(t&&v===null){v=n;for(let e of b)clearTimeout(e.id),e.id=void 0}else if(!t&&v!==null){y+=Math.max(0,n-v),v=null;for(let e of b)x(e)}}let C=()=>{_=!0,S()},w=()=>{_=!1,S()},T=()=>{g?.hidden||(_=!1),S()};function E(e,t){typeof e?.[t]==`function`&&(e[t](`visibilitychange`,T),e[t](`freeze`,C),e[t](`resume`,w))}function D(){return S(),(v??performance.now())-y}S();let O=(e,t)=>Object.fromEntries(t.split(` `).map(t=>[`chr_${t}`,e]));({...O(`female`,`professor food_worker student_skirt dress_summer student_denim nurse_scrubs cashier researcher`),...O(`male`,`student_orange_tee student_sweater casual_flannel campus_worker bus_driver police_officer athlete player_varsity student_shorts casual_plaid student_rainshell gameday_fan grad_student`)});let k=Math.PI*2,A=(e,t=0,n=1)=>e<t?t:e>n?n:e;var j=class{b0;b1;a1;a2;half;z1=0;z2=0;total=0;acc=0;prev=0;mx=0;p=0;n=0;constructor(e){let t=k*A(120,15,e*.45)/e,n=Math.cos(t),r=Math.sin(t)/1.2,i=1+r;this.b0=(1+n)/2/i,this.b1=-(1+n)/i,this.a1=-2*n/i,this.a2=(1-r)/i,this.half=Math.round(e*.1)>>1}feed(e,t=e.length){let n=this.b0,r=this.b1,i=this.a1,a=this.a2,o=this.half,s=this.z1,c=this.z2,l=this.total,u=this.acc,d=this.prev,f=this.mx,p=this.p,m=this.n;for(let h=0;h<t;){let g=Math.min(t-h,o-m%o),_=h+g;for(;h<_;h++){let t=e[h],o=n*t+s;s=r*t-i*o+c,c=n*t-a*o;let d=o*o;l+=d,u+=d;let f=t<0?-t:t;f>p&&(p=f)}(m+=g)%o===0&&(f=Math.max(f,u+d),d=u,u=0)}this.z1=s,this.z2=c,this.total=l,this.acc=u,this.prev=d,this.mx=f,this.p=p,this.n=m}into(e,t){let n=Math.max(this.mx,this.acc+this.prev);return e.l=Math.max(e.l,Math.max(0,Math.sqrt(t?this.total/this.n:n/(this.half*2)))),e.pk=Math.max(e.pk,this.p),e}};let M=[];self.onmessage=e=>{let{id:t,ch:n,rate:r,whole:i,count:a,first:o,last:s}=e.data;o&&(M=n.map(()=>new j(r))),n.forEach((e,t)=>M[t].feed(e,a));let c={id:t,back:n};if(s){let e={l:0,pk:0};for(let t of M)t.into(e,i);M=[],Object.assign(c,e)}self.postMessage(c,n.map(e=>e.buffer))}})();