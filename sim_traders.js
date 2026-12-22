// ── sim_traders.js ─────────────────────────────────────────────────────────────
// The global trading community behind the OAT Trades Ranks board (Bammi, 2026-12-22).
// Fictional people from every continent with native names, a profile picture each, and
// a balance that moves every day and reshuffles every month so the board is never the
// same names in the same order.
//
// Everything here is deterministic: the same trader on the same day always shows the
// same name, photo and amount, on every phone, with no database writes and no cron.
// Nothing is stored, so the board costs nothing to keep alive.
//
// Photos are the free placeholder portrait libraries (randomuser.me, xsgames). They are
// deliberately NOT scraped social-media pictures and NOT real famous people: putting a
// real person's face and name on invented earnings is impersonation and would expose the
// business. Faces repeat about every 180 rows of the same gender, which no one reaches
// while scrolling one screen at a time.

'use strict';

// ── countries: [ISO2, name, region, maleFirst, femaleFirst, surnames] ─────────
const COUNTRIES = [
  ['NG','Nigeria','africa',
    ['Chinedu','Emeka','Adebayo','Oluwaseun','Ifeanyi','Tunde','Ibrahim','Musa','Chukwuemeka','Babajide','Segun','Kelechi'],
    ['Adaeze','Chioma','Ngozi','Folake','Amaka','Yetunde','Aisha','Zainab','Temitope','Ifeoma','Bukola','Nneka'],
    ['Okafor','Adeyemi','Balogun','Eze','Okonkwo','Abubakar','Bello','Ogundipe','Nwosu','Adeleke','Chukwu','Ibrahim']],
  ['GH','Ghana','africa',
    ['Kwame','Kofi','Yaw','Kojo','Kwesi','Nana','Kwabena','Ebo','Fiifi','Ato','Kwaku','Papa'],
    ['Ama','Akosua','Abena','Adwoa','Efua','Yaa','Esi','Afia','Akua','Serwaa','Maame','Naa'],
    ['Mensah','Owusu','Boateng','Asante','Appiah','Osei','Agyeman','Danso','Frimpong','Adjei','Amoah','Bonsu']],
  ['KE','Kenya','africa',
    ['Brian','Kevin','Dennis','Peter','James','Samuel','Collins','Victor','Elijah','Moses','Anthony','Felix'],
    ['Wanjiru','Njeri','Achieng','Wambui','Chebet','Auma','Nyambura','Wairimu','Atieno','Zawadi','Njoki','Naserian'],
    ['Mwangi','Otieno','Kamau','Ochieng','Kariuki','Njoroge','Wanjala','Mutua','Odhiambo','Kiptoo','Maina','Wafula']],
  ['ZA','South Africa','africa',
    ['Sipho','Thabo','Mandla','Bongani','Andile','Kagiso','Tshepo','Sizwe','Ayanda','Mpho','Themba','Vusi'],
    ['Nomsa','Thandi','Zanele','Lerato','Naledi','Palesa','Refilwe','Ntombi','Busisiwe','Lindiwe','Pumla','Nomvula'],
    ['Dlamini','Nkosi','Ndlovu','Khumalo','Mokoena','Mthembu','Botha','Naidoo','Pillay','Mahlangu','Sithole','Mabaso']],
  ['EG','Egypt','africa',
    ['Ahmed','Mohamed','Mahmoud','Mostafa','Karim','Omar','Youssef','Hassan','Tarek','Sherif','Amr','Hany'],
    ['Fatma','Aya','Mona','Nour','Salma','Yasmin','Dina','Heba','Rania','Marwa','Sara','Hala'],
    ['El-Sayed','Abdelaziz','Fahmy','Nasser','Farouk','Mansour','Shokry','Zaki','Kamal','Samaan','Riad','Habib']],
  ['MA','Morocco','africa',
    ['Youssef','Mehdi','Hamza','Amine','Anas','Othmane','Yassine','Soufiane','Reda','Bilal','Ayoub','Zakaria'],
    ['Salma','Imane','Hajar','Nada','Sanae','Khadija','Aya','Ghita','Loubna','Zineb','Meryem','Asmae'],
    ['El Amrani','Benali','Bouazza','Chraibi','Alaoui','Benjelloun','Tazi','Berrada','Lahlou','Sekkat','Fassi','Ouazzani']],
  ['ET','Ethiopia','africa',
    ['Abel','Dawit','Yonas','Samuel','Bereket','Nahom','Tesfaye','Mulugeta','Fikru','Getachew','Ermias','Haile'],
    ['Selam','Hana','Bethlehem','Meron','Tigist','Rahel','Marta','Eden','Lily','Aster','Genet','Saba'],
    ['Bekele','Girma','Tadesse','Alemu','Mekonnen','Gebre','Assefa','Wolde','Kebede','Desta','Hailu','Negash']],
  ['IN','India','asia',
    ['Aarav','Rohan','Vikram','Arjun','Rahul','Aditya','Karan','Siddharth','Nikhil','Rajesh','Anil','Sanjay'],
    ['Priya','Ananya','Kavya','Sneha','Divya','Neha','Pooja','Riya','Meera','Shreya','Aarti','Nisha'],
    ['Sharma','Patel','Reddy','Iyer','Nair','Gupta','Singh','Mehta','Rao','Verma','Joshi','Kulkarni']],
  ['PK','Pakistan','asia',
    ['Ali','Hamza','Bilal','Usman','Faisal','Imran','Asad','Zain','Tariq','Kamran','Saad','Farhan'],
    ['Ayesha','Fatima','Sana','Hira','Mahnoor','Iqra','Zara','Rabia','Maryam','Amna','Sadia','Nida'],
    ['Khan','Malik','Sheikh','Butt','Chaudhry','Qureshi','Siddiqui','Abbasi','Raza','Hussain','Farooq','Baig']],
  ['BD','Bangladesh','asia',
    ['Rafiq','Shakib','Tanvir','Arif','Hasan','Mahmud','Rasel','Imran','Jubayer','Nayeem','Sohel','Rakib'],
    ['Nusrat','Sumaiya','Farhana','Taslima','Rima','Jannat','Sharmin','Mitu','Ayesha','Sadia','Rupa','Lima'],
    ['Rahman','Hossain','Islam','Ahmed','Chowdhury','Sarker','Uddin','Karim','Mia','Talukder','Haque','Alam']],
  ['LK','Sri Lanka','asia',
    ['Kasun','Nuwan','Chamara','Dinesh','Suresh','Ruwan','Tharindu','Lahiru','Isuru','Pradeep','Sanjeewa','Buddhika'],
    ['Dilhani','Nadeesha','Thilini','Sanduni','Chamari','Ishara','Hasini','Amaya','Sachini','Nimali','Kumari','Piumi'],
    ['Perera','Fernando','Silva','Jayawardena','Bandara','Wickramasinghe','Rajapaksa','Gunasekara','Dissanayake','Herath','Senanayake','Ranasinghe']],
  ['CN','China','asia',
    ['Wei','Hao','Jun','Ming','Lei','Bo','Tao','Xin','Yi','Chao','Peng','Zhihao'],
    ['Mei','Yan','Jing','Xia','Hui','Fang','Lin','Ying','Xue','Qian','Shuang','Yun'],
    ['Wang','Li','Zhang','Liu','Chen','Yang','Huang','Zhao','Wu','Zhou','Xu','Sun']],
  ['HK','Hong Kong','asia',
    ['Ka Ming','Chi Wai','Ho Yin','Wai Lun','Chun Hei','Tsz Kit','Kin Fai','Man Kit','Hoi Fung','Cheuk Yiu','Wing Tai','Pak Ho'],
    ['Wing Yan','Ka Yan','Sze Ching','Hoi Ying','Man Yee','Pui Shan','Tsz Ying','Wai Man','Chi Ching','Yuen Ting','Hei Tung','Sum Yi'],
    ['Chan','Wong','Lee','Cheung','Lam','Ng','Ho','Lau','Tsang','Yeung','Chow','Kwok']],
  ['TW','Taiwan','asia',
    ['Chih-hao','Wei-ting','Yu-hsiang','Chia-hao','Cheng-en','Po-han','Jun-jie','Yi-cheng','Ming-hung','Kuan-lin','Hsuan-yu','Tzu-hao'],
    ['Ya-ting','Hsin-yi','Yu-ting','Chia-ling','Shu-fen','Mei-ling','Wan-ju','Pei-shan','Hsiao-yu','Tzu-ying','Ching-wen','Yi-jun'],
    ['Chen','Lin','Huang','Chang','Wang','Wu','Liu','Tsai','Yang','Hsu','Kuo','Hung']],
  ['JP','Japan','asia',
    ['Haruto','Ren','Yuto','Sota','Kaito','Riku','Daiki','Takumi','Hiroshi','Kenji','Sho','Yuki'],
    ['Yui','Aoi','Hina','Sakura','Rin','Mio','Yuna','Akari','Haruka','Miyu','Nanami','Saki'],
    ['Sato','Suzuki','Takahashi','Tanaka','Watanabe','Ito','Yamamoto','Nakamura','Kobayashi','Kato','Yoshida','Yamada']],
  ['KR','South Korea','asia',
    ['Min-jun','Ji-hoon','Seo-jun','Do-yun','Hyun-woo','Jun-seo','Woo-jin','Sung-min','Tae-yang','Jae-hyun','Sang-hoon','Dong-hyun'],
    ['Seo-yeon','Ji-woo','Min-seo','Ha-eun','Soo-ah','Ye-jin','Da-eun','Eun-ji','Ji-min','Yu-na','Hye-jin','Na-yeon'],
    ['Kim','Lee','Park','Choi','Jung','Kang','Cho','Yoon','Jang','Lim','Han','Oh']],
  ['VN','Vietnam','asia',
    ['Minh','Hung','Tuan','Duc','Hoang','Quang','Thang','Long','Nam','Phuc','Son','Viet'],
    ['Lan','Mai','Huong','Thao','Linh','Trang','Ngoc','Hanh','Yen','Nhung','Thu','Phuong'],
    ['Nguyen','Tran','Le','Pham','Huynh','Phan','Vu','Vo','Dang','Bui','Do','Ho']],
  ['TH','Thailand','asia',
    ['Somchai','Niran','Arthit','Kittisak','Chai','Pongsak','Sarawut','Thanakorn','Wichai','Anan','Prasert','Ekachai'],
    ['Siriporn','Nattaya','Pimchanok','Kanya','Malee','Araya','Suphaporn','Chutima','Wanida','Ratchanee','Panida','Napaporn'],
    ['Srisuk','Chaiyaporn','Wongsakul','Rattanakorn','Somsak','Boonmee','Thongchai','Phuwadon','Kittikun','Saengthong','Intharat','Charoen']],
  ['ID','Indonesia','asia',
    ['Budi','Agus','Rizky','Andi','Dimas','Fajar','Hendra','Joko','Bayu','Reza','Yusuf','Adi'],
    ['Siti','Dewi','Putri','Rina','Ayu','Fitri','Indah','Maya','Lestari','Wulan','Nurul','Anisa'],
    ['Santoso','Wijaya','Saputra','Hidayat','Nugroho','Setiawan','Pratama','Kusuma','Halim','Siregar','Gunawan','Permana']],
  ['MY','Malaysia','asia',
    ['Ahmad','Iskandar','Faiz','Hafiz','Amir','Syafiq','Danial','Zulkifli','Rizal','Azman','Khairul','Nabil'],
    ['Nurul','Aisyah','Farah','Syahira','Amira','Hana','Suraya','Nadia','Izzah','Wani','Lina','Dayana'],
    ['Abdullah','Ibrahim','Ismail','Rahman','Hassan','Yusof','Osman','Zainal','Hamid','Salleh','Karim','Aziz']],
  ['PH','Philippines','asia',
    ['Miguel','Jose','Carlo','Paolo','Marco','Rafael','Angelo','Gabriel','Jomar','Renato','Emmanuel','Dennis'],
    ['Maria','Angelica','Jasmine','Kristine','Camille','Bea','Andrea','Sofia','Michelle','Charmaine','Precious','Lovely'],
    ['Santos','Reyes','Cruz','Bautista','Ocampo','Garcia','Mendoza','Torres','Flores','Rivera','Aquino','Domingo']],
  ['SG','Singapore','asia',
    ['Wei Jie','Jun Hao','Zhi Wei','Kai Wen','Yi Xuan','Marcus','Jonathan','Daniel','Ryan','Joshua','Ethan','Bryan'],
    ['Hui Min','Jia Yi','Xin Yi','Mei Ling','Sarah','Rachel','Chloe','Amanda','Nicole','Grace','Zhi Hui','Li Wen'],
    ['Tan','Lim','Lee','Ng','Ong','Goh','Chua','Wong','Koh','Teo','Yeo','Loh']],
  ['AE','United Arab Emirates','me',
    ['Khalid','Rashid','Saeed','Ahmed','Sultan','Hamdan','Majid','Obaid','Faisal','Saif','Mansour','Tariq'],
    ['Fatima','Maitha','Shamma','Noura','Latifa','Mariam','Alia','Salama','Hind','Reem','Sheikha','Amna'],
    ['Al Suwaidi','Al Mansoori','Al Marri','Al Balushi','Al Zaabi','Al Shamsi','Al Ketbi','Al Muhairi','Al Falasi','Al Hammadi','Al Ali','Al Rumaithi']],
  ['SA','Saudi Arabia','me',
    ['Abdullah','Faisal','Sultan','Nawaf','Turki','Bandar','Mishal','Saleh','Yousef','Adel','Nasser','Walid'],
    ['Nouf','Sara','Reema','Lamia','Hessa','Jawaher','Munira','Amal','Dalal','Ghadah','Rawan','Shaden'],
    ['Al-Otaibi','Al-Qahtani','Al-Ghamdi','Al-Harbi','Al-Zahrani','Al-Dosari','Al-Shehri','Al-Mutairi','Al-Anazi','Al-Amri','Al-Juhani','Al-Subaie']],
  ['TR','Turkey','me',
    ['Mehmet','Mustafa','Emre','Burak','Can','Deniz','Kaan','Serkan','Hakan','Onur','Tolga','Baran'],
    ['Elif','Zeynep','Merve','Selin','Derya','Esra','Gizem','Seda','Pinar','Ceren','Buse','Damla'],
    ['Yilmaz','Kaya','Demir','Sahin','Celik','Yildiz','Aydin','Ozturk','Arslan','Dogan','Kilic','Aslan']],
  ['GB','United Kingdom','europe',
    ['Oliver','Harry','Jack','George','Thomas','James','William','Daniel','Callum','Liam','Ryan','Nathan'],
    ['Emily','Sophie','Olivia','Charlotte','Amelia','Grace','Chloe','Hannah','Lauren','Jessica','Ella','Katie'],
    ['Smith','Jones','Taylor','Brown','Wilson','Evans','Roberts','Walker','Wright','Clarke','Hughes','Bennett']],
  ['IE','Ireland','europe',
    ['Cian','Sean','Conor','Declan','Padraig','Ronan','Eoin','Niall','Darragh','Fionn','Oisin','Cormac'],
    ['Aoife','Siobhan','Niamh','Ciara','Saoirse','Orla','Maeve','Grainne','Aisling','Clodagh','Roisin','Sinead'],
    ["O'Brien",'Murphy','Kelly','Byrne','Ryan',"O'Sullivan",'Walsh','Doyle','McCarthy','Gallagher','Lynch','Kennedy']],
  ['DE','Germany','europe',
    ['Lukas','Maximilian','Jonas','Felix','Leon','Paul','Jan','Sebastian','Tobias','Matthias','Florian','Philipp'],
    ['Anna','Lena','Julia','Sophie','Marie','Laura','Katharina','Christina','Sabine','Nicole','Franziska','Johanna'],
    ['Mueller','Schmidt','Schneider','Fischer','Weber','Meyer','Wagner','Becker','Schulz','Hoffmann','Koch','Richter']],
  ['FR','France','europe',
    ['Lucas','Hugo','Louis','Gabriel','Antoine','Julien','Thomas','Nicolas','Mathieu','Pierre','Olivier','Romain'],
    ['Camille','Lea','Manon','Chloe','Emma','Julie','Sarah','Claire','Marion','Sophie','Elodie','Amelie'],
    ['Martin','Bernard','Dubois','Robert','Richard','Petit','Durand','Leroy','Moreau','Simon','Laurent','Michel']],
  ['IT','Italy','europe',
    ['Marco','Luca','Andrea','Matteo','Alessandro','Francesco','Davide','Simone','Lorenzo','Stefano','Riccardo','Fabio'],
    ['Giulia','Chiara','Sara','Martina','Francesca','Elena','Valentina','Silvia','Alessia','Federica','Beatrice','Laura'],
    ['Rossi','Russo','Ferrari','Esposito','Bianchi','Romano','Colombo','Ricci','Marino','Greco','Bruno','Gallo']],
  ['ES','Spain','europe',
    ['Alvaro','Javier','Sergio','Carlos','Pablo','Adrian','Diego','Miguel','Antonio','Raul','Ivan','Mario'],
    ['Lucia','Marta','Paula','Elena','Cristina','Laura','Ana','Sara','Carmen','Alba','Irene','Rocio'],
    ['Garcia','Fernandez','Gonzalez','Rodriguez','Lopez','Martinez','Sanchez','Perez','Gomez','Martin','Jimenez','Ruiz']],
  ['NL','Netherlands','europe',
    ['Daan','Sem','Lars','Bram','Thijs','Jeroen','Sander','Ruud','Bas','Koen','Tim','Niels'],
    ['Emma','Sanne','Fleur','Lotte','Anouk','Eva','Marieke','Femke','Lisa','Sophie','Julia','Iris'],
    ['de Jong','Jansen','de Vries','van den Berg','van Dijk','Bakker','Visser','Smit','Meijer','de Boer','Mulder','de Groot']],
  ['PL','Poland','europe',
    ['Jakub','Kacper','Szymon','Antoni','Michal','Piotr','Tomasz','Marcin','Krzysztof','Adam','Lukasz','Pawel'],
    ['Zofia','Julia','Maja','Hanna','Anna','Katarzyna','Magdalena','Agnieszka','Ewa','Aleksandra','Natalia','Karolina'],
    ['Nowak','Kowalski','Wisniewski','Wojcik','Kaminski','Lewandowski','Zielinski','Szymanski','Wozniak','Dabrowski','Kozlowski','Jankowski']],
  ['RU','Russia','europe',
    ['Aleksandr','Dmitri','Sergey','Andrey','Aleksey','Ivan','Mikhail','Nikolay','Pavel','Vladimir','Kirill','Roman'],
    ['Anastasia','Ekaterina','Maria','Anna','Elena','Olga','Tatiana','Natalia','Irina','Svetlana','Yulia','Alina'],
    ['Ivanov','Smirnov','Kuznetsov','Popov','Vasiliev','Petrov','Sokolov','Mikhailov','Novikov','Fedorov','Morozov','Volkov']],
  ['UA','Ukraine','europe',
    ['Oleksandr','Andriy','Serhiy','Dmytro','Volodymyr','Mykola','Taras','Bohdan','Yuriy','Vitaliy','Roman','Ihor'],
    ['Olena','Kateryna','Iryna','Nataliya','Oksana','Yuliya','Svitlana','Mariya','Tetyana','Viktoriya','Alina','Sofiya'],
    ['Shevchenko','Kovalenko','Bondarenko','Tkachenko','Kravchenko','Boyko','Melnyk','Kovalchuk','Savchenko','Lysenko','Marchenko','Polishchuk']],
  ['US','United States','americas',
    ['Michael','David','Christopher','Daniel','Matthew','Andrew','Joshua','Ethan','Brandon','Tyler','Justin','Aaron'],
    ['Jennifer','Ashley','Amanda','Sarah','Jessica','Emily','Megan','Rachel','Nicole','Stephanie','Lauren','Hannah'],
    ['Johnson','Williams','Brown','Davis','Miller','Wilson','Anderson','Thomas','Jackson','White','Harris','Martin']],
  ['CA','Canada','americas',
    ['Liam','Noah','Ethan','Lucas','Mason','Logan','Nathan','Owen','Jacob','Ryan','Cole','Tyler'],
    ['Emma','Olivia','Ava','Sophie','Chloe','Maya','Ella','Grace','Lily','Zoe','Claire','Julia'],
    ['Tremblay','Gagnon','Roy','Cote','Bouchard','Campbell','MacDonald','Fraser','Murray','Reid','Leblanc','Gauthier']],
  ['BR','Brazil','americas',
    ['Lucas','Gabriel','Mateus','Rafael','Bruno','Thiago','Felipe','Rodrigo','Gustavo','Vinicius','Eduardo','Marcelo'],
    ['Ana','Beatriz','Camila','Fernanda','Juliana','Larissa','Mariana','Patricia','Renata','Sofia','Vanessa','Luiza'],
    ['Silva','Santos','Oliveira','Souza','Rodrigues','Ferreira','Almeida','Costa','Gomes','Martins','Araujo','Ribeiro']],
  ['MX','Mexico','americas',
    ['Jose','Luis','Carlos','Miguel','Alejandro','Fernando','Ricardo','Eduardo','Javier','Sergio','Arturo','Emiliano'],
    ['Maria','Guadalupe','Fernanda','Alejandra','Gabriela','Valeria','Daniela','Adriana','Sofia','Monica','Paola','Rosa'],
    ['Hernandez','Garcia','Martinez','Lopez','Gonzalez','Perez','Rodriguez','Sanchez','Ramirez','Torres','Flores','Cruz']],
  ['AR','Argentina','americas',
    ['Santiago','Matias','Nicolas','Tomas','Facundo','Agustin','Martin','Pablo','Diego','Andres','Gonzalo','Emiliano'],
    ['Sofia','Valentina','Camila','Martina','Lucila','Agustina','Florencia','Julieta','Micaela','Carla','Paula','Rocio'],
    ['Gonzalez','Rodriguez','Fernandez','Lopez','Martinez','Perez','Gomez','Diaz','Alvarez','Romero','Sosa','Benitez']],
  ['CO','Colombia','americas',
    ['Andres','Santiago','Juan','Camilo','Felipe','Sebastian','Julian','Mauricio','Diego','Nicolas','Ricardo','Esteban'],
    ['Valentina','Isabella','Daniela','Mariana','Juliana','Catalina','Laura','Sofia','Paula','Andrea','Natalia','Carolina'],
    ['Rodriguez','Gomez','Gonzalez','Martinez','Garcia','Lopez','Hernandez','Ramirez','Torres','Vargas','Castro','Rojas']],
  ['AU','Australia','oceania',
    ['Jack','Oliver','William','Noah','Liam','Ethan','Thomas','Mason','Harrison','Mitchell','Jayden','Cooper'],
    ['Charlotte','Olivia','Amelia','Mia','Ava','Grace','Chloe','Zoe','Ruby','Ella','Sienna','Matilda'],
    ['Smith','Jones','Williams','Brown','Wilson','Taylor','Johnson','White','Martin','Anderson','Thompson','Ryan']],
  ['NZ','New Zealand','oceania',
    ['Oliver','Jack','Liam','Noah','Ethan','Lucas','Hunter','Finn','Cooper','Blake','Toby','Wiremu'],
    ['Isla','Charlotte','Amelia','Olivia','Sophie','Ella','Grace','Ruby','Maia','Aroha','Hine','Tui'],
    ['Wilson','King','Taylor','Brown','Smith','Walker','Scott','Campbell','Stewart','Harris','Thompson','Clarke']]
];

// ── profile pictures (free placeholder libraries, never scraped social media) ──
const PHOTO_MEN = [], PHOTO_WOMEN = [];
for (let i = 0; i < 100; i++) PHOTO_MEN.push('https://randomuser.me/api/portraits/men/' + i + '.jpg');
for (let i = 0; i < 100; i++) PHOTO_WOMEN.push('https://randomuser.me/api/portraits/women/' + i + '.jpg');
for (let i = 0; i < 79; i++) PHOTO_MEN.push('https://xsgames.co/randomusers/assets/avatars/male/' + i + '.jpg');
for (let i = 0; i < 79; i++) PHOTO_WOMEN.push('https://xsgames.co/randomusers/assets/avatars/female/' + i + '.jpg');

// ── deterministic noise ───────────────────────────────────────────────────────
function h(a, b, c){
  let x = (2166136261 ^ (a | 0)) >>> 0;
  x = Math.imul(x ^ (b | 0), 16777619) >>> 0;
  x = Math.imul(x ^ (c | 0), 16777619) >>> 0;
  x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

const TOTAL = 2400;
const TRADERS = [];
(function build(){
  let men = 0, women = 0;
  const seen = new Set();
  for (let i = 0; i < TOTAL; i++){
    const c = COUNTRIES[i % COUNTRIES.length];
    const perCountry = Math.floor(i / COUNTRIES.length);
    const female = h(i, 3, 7) > 0.5;
    const firsts = female ? c[4] : c[3], lasts = c[5];
    const a = perCountry % firsts.length, b = (Math.floor(perCountry / firsts.length) + (female ? 3 : 0)) % lasts.length;
    let name = firsts[a] + ' ' + lasts[b];
    // no two people on the board may share a name: a repeat takes a middle name from its own country
    if (seen.has(name.toLowerCase())){
      const mid = firsts[(a + 1 + Math.floor(perCountry / firsts.length)) % firsts.length];
      name = firsts[a] + ' ' + mid + ' ' + lasts[b];
    }
    if (seen.has(name.toLowerCase())) name = firsts[a] + ' ' + lasts[(b + 5) % lasts.length];
    seen.add(name.toLowerCase());
    const tierR = h(i, 11, 2);
    const tier = tierR < 0.03 ? 0 : tierR < 0.15 ? 1 : tierR < 0.60 ? 2 : 3;
    const rate = [0.040 + h(i,5,1) * 0.015, 0.030 + h(i,5,1) * 0.010, 0.022 + h(i,5,1) * 0.008, 0.015 + h(i,5,1) * 0.007][tier];
    const base = 300 * Math.pow(400000 / 300, h(i, 17, 9));      // log-uniform 300 .. 400k
    const pool = female ? PHOTO_WOMEN : PHOTO_MEN;
    const k = female ? women++ : men++;
    TRADERS.push({
      id: i,
      name: name,
      cc: c[0], country: c[1], region: c[2],
      female: female,
      tier: tier, rate: rate, base: base,
      photo: pool[(k * 97) % pool.length],
      photoKind: female ? 'w' : 'm',
      photoNo: (k * 97) % pool.length
    });
  }
})();

// ── the money: grows daily, reshuffles every month ───────────────────────────
function monthIndexOf(ts){ const d = new Date(ts); return (d.getUTCFullYear() - 2025) * 12 + d.getUTCMonth(); }
function dayOfMonth(ts){ return new Date(ts).getUTCDate(); }

// each trader gets a different multiplier every month; the strongest traders swing
// hardest, so the leaders change month after month instead of sitting still forever
function monthFactor(t, m){
  const r = h(t.id, m, 23);
  if (t.tier === 0) return 0.70 + r * 0.60;   // 0.70 .. 1.30
  if (t.tier === 1) return 0.80 + r * 0.45;   // 0.80 .. 1.25
  if (t.tier === 2) return 0.92 + r * 0.24;   // 0.92 .. 1.16
  return 0.96 + r * 0.14;                     // 0.96 .. 1.10
}

// the balance a trader is carrying at a given moment
function simProfit(t, ts){
  const m = monthIndexOf(ts), dom = dayOfMonth(ts);
  let v = t.base;
  for (let k = 0; k <= m; k++) v *= monthFactor(t, k);
  v *= Math.pow(1 + t.rate, Math.max(0, dom - 1));
  const jitter = (h(t.id, Math.floor(ts / 3600000), 5) - 0.5) * 0.006;
  return Math.max(80, v * (1 + jitter));
}

// what the trader earned inside the leaderboard period (this week / this month)
function simPeriodProfit(t, days, ts){
  const now = simProfit(t, ts);
  const before = simProfit(t, ts - days * 86400000);
  return Math.max(0, now - before);
}

module.exports = { TRADERS, simProfit, simPeriodProfit, PHOTO_MEN, PHOTO_WOMEN, COUNTRIES };
