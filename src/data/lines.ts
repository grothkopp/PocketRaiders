import type { Tx } from '../core/i18n';

/** What raiders call out to each other. */
export const LINES = {
  frieden: [['Don’t shoot!', 'Nicht schießen!'], ['Easy. I’m only here for scrap.', 'Ganz ruhig. Ich will nur Schrott.'], ['Friendly! I’m friendly!', 'Ich tu dir nichts, ja?'], ['Enough here for two.', 'Reicht für uns beide.']],
  gruss: [['Quiet over there. Mostly.', 'Da drüben ist es ruhig. Meistens.'], ['Keep your head down.', 'Kopf unten halten.'], ['Seen the big one yet?', 'Hast du den Großen schon gesehen?']],
  dabei: [['All right. Together.', 'Na gut. Zusammen.'], ['I’ll cover you.', 'Ich deck dich.'], ['Lead on, I’m behind you.', 'Geh vor, ich bin hinter dir.']],
  nein: [['No thanks. I work alone.', 'Danke, ich arbeite allein.'], ['Not today.', 'Heute nicht.']],
  warnung: [['Take that gun down!', 'Waffe runter!'], ['Stop aiming at me!', 'Hör auf, auf mich zu zielen!']],
  abstand: [['That’s close enough.', 'Nah genug.'], ['Stay back!', 'Bleib weg!']],
  feind: [['There you are.', 'Da bist du ja.'], ['Drop the bag!', 'Lass den Rucksack da!'], ['Contact!', 'Kontakt!'], ['Wrong turn.', 'Falsch abgebogen.']],
  verrat: [['Nothing personal.', 'Nimm’s nicht persönlich.'], ['Sorry. Really.', 'Tut mir leid. Wirklich.'], ['You carry too much for one person.', 'Du trägst zu viel für einen allein.']],
  getroffen: [['I’m hit!', 'Ich bin getroffen!'], ['What did I do to you?', 'Was hab ich dir getan?'], ['Damn it!', 'Verdammt!']],
  flucht: [['I’m out of here!', 'Ich bin weg!'], ['No, no, no.', 'Nein, nein, nein.']],
  maschine: [['Machine!', 'Maschine!'], ['It has seen us!', 'Sie hat uns gesehen!'], ['Not that one again.', 'Nicht die schon wieder.']],
  gross: [['Get inside. Now.', 'Rein. Sofort.'], ['Don’t move. It’s right above us.', 'Nicht bewegen. Er steht genau über uns.']],
  verloren: [['Where did you go?', 'Wo bist du hin?'], ['Come out.', 'Komm raus.'], ['I can hear you.', 'Ich hör dich.']],
  nachladen: [['Reloading!', 'Lade nach!']],
  boden: [['I’m down! Help!', 'Ich lieg am Boden! Hilfe!'], ['Please.', 'Bitte.']],
  danke: [['Thanks. I owe you.', 'Danke. Du hast was gut.'], ['You didn’t have to do that.', 'Das hättest du nicht tun müssen.']],
  lift: [['Lift is coming. Watch the edges.', 'Der Korb kommt. Ränder im Blick behalten.'], ['Room for one more.', 'Einer passt noch rein.']],
  getoetet: [['Quiet now.', 'Ruhe jetzt.'], ['One less.', 'Einer weniger.']],
  schicht: [['The shift is over. You can go home.', 'Feierabend.']],
} satisfies Record<string, Tx[]>;
export type LineKey = keyof typeof LINES;

export const EMOTES: { id: 'frieden' | 'komm' | 'danke' | 'weg' | 'schicht'; label: Tx }[] = [
  { id: 'frieden', label: ['Don’t shoot!', 'Nicht schießen!'] }, { id: 'komm', label: ['Come with me', 'Komm mit'] },
  { id: 'danke', label: ['Thanks', 'Danke'] }, { id: 'weg', label: ['Stay back!', 'Bleib weg!'] },
  { id: 'schicht', label: ['The shift is over', 'Feierabend'] },
];
export const NAMES = ['Mareike', 'Jupp', 'Ilse', 'Kowalski', 'Öztürk', 'Benno', 'Wanda', 'Teichmann', 'Renate', 'Yusuf', 'Piet', 'Grabowski', 'Lotte', 'Hakan', 'Fiete', 'Sabine', 'Krause', 'Dragan', 'Edda', 'Uwe', 'Nadja', 'Malte', 'Rosi', 'Zielinski'];
