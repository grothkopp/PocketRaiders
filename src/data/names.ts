import { getLang } from '../core/i18n';

/** Ortsnamen stehen in den Karten auf Deutsch; hier die englische Fassung. */
const EN: Record<string, string> = {
  'Bagger 293': 'Excavator 293', 'Altenrode': 'Altenrode', 'Gasthof Zur Linde': 'Linden Inn', 'Kirche': 'Church', 'Kohlebunker': 'Coal Bunker',
  'Tagesanlagen': 'Pithead', 'Kaue': 'Washhouse', 'Pförtner': 'Gatehouse', 'Werkstatt': 'Workshop', 'Kühlturm': 'Cooling Tower', 'Grubensohle': 'Pit Floor',
  'Pumpenhaus': 'Pump House', 'Camp am Hang': 'Slope Camp', 'Schacht Anna': 'Shaft Anna', 'Schacht Ost': 'East Shaft', 'Wetterschacht': 'Air Shaft',
  'Schacht Süd': 'South Shaft', 'Notschacht Sohle': 'Pit Hatch', 'Notschacht Friedhof': 'Graveyard Hatch',
  'MS Dorothea': 'MS Dorothea', 'Kaikante': 'Quayside', 'Containerfeld': 'Container Yard', 'Zollhalle': 'Customs Hall', 'Kühlhaus': 'Cold Store',
  'Hafenamt': 'Harbour Office', 'Imbiss Kombüse': 'Galley Snack Bar', 'Seemannsheim': 'Sailors’ Home', 'Leuchtfeuer': 'Lighthouse', 'Wärterhaus': 'Keeper’s House',
  'Fischerhütten': 'Fishing Huts', 'Schleuse West': 'West Lock', 'Lotsenschacht': 'Pilot Shaft', 'Pumpwerk': 'Pumping Station', 'Schacht Südufer': 'South Bank Shaft',
  'Notschacht Priel': 'Tideway Hatch', 'Notschacht Feld': 'Yard Hatch',
  'Lauschposten': 'Listening Post', 'Technikraum': 'Equipment Room', 'Wachstube': 'Guardroom', 'Schule 14': 'School 14', 'Kaufhalle': 'Supermarket', 'Trinkhalle': 'Kiosk',
  'Poliklinik': 'Clinic', 'Umspannwerk': 'Substation', 'Der Gefallene': 'The Fallen One', 'Haltestelle West': 'West Stop', 'Schacht Nordost': 'Northeast Shaft',
  'Bunker A': 'Bunker A', 'Klärwerk': 'Sewage Works', 'Notschacht Hügel': 'Hill Hatch', 'Notschacht Garagen': 'Garage Hatch',
};
export const placeName = (de: string) => (getLang() === 'en' ? EN[de] ?? de : de);
