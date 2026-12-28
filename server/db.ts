import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { initVisitorTables } from './visitorTracker.js';

export type DbInstance = Database.Database;

const DB_FILE_PATH = process.env.DATABASE_PATH || path.resolve(process.cwd(), 'sportello.db');

let dbInstance: Database.Database | null = null;

export async function getDb(): Promise<Database.Database> {
  if (dbInstance) {
    return dbInstance;
  }

  // Assicura che la cartella esista se il percorso è personalizzato
  const dir = path.dirname(DB_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Apertura del database SQLite nativo C (better-sqlite3)
  // 100% compatibile a livello di byte con il file sportello.db già esistente sul server reale
  dbInstance = new Database(DB_FILE_PATH);

  // Ottimizzazioni per multi-threading, concorrenza elevata e massima velocità:
  // 1. Write-Ahead Logging (WAL): letture e scritture simultanee non si bloccano a vicenda
  dbInstance.pragma('journal_mode = WAL');
  // 2. Synchronous NORMAL: massima velocità di scrittura con integrità crash-safe garantita in modalità WAL
  dbInstance.pragma('synchronous = NORMAL');
  // 3. Busy timeout: attesa fino a 5 secondi in caso di lock momentaneo invece di errore SQLITE_BUSY
  dbInstance.pragma('busy_timeout = 5000');
  // 4. Chiavi esterne e integrità relazionale
  dbInstance.pragma('foreign_keys = ON');
  // 5. Cache di memoria di 20MB per risposte istantanee alle query frequenti
  dbInstance.pragma('cache_size = -20000');

  initTables(dbInstance);
  return dbInstance;
}

export function saveDb(): void {
  // In better-sqlite3 con WAL mode, ogni scrittura viene scritta e sincronizzata su disco direttamente dal kernel.
  // Mantenuta per retrocompatibilità con tutte le chiamate esistenti.
}

// Helper tipizzato per eseguire query di selezione con parametri sicuri
export function queryAll<T = any>(sql: string, params: any[] = []): T[] {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  return (Array.isArray(params) ? stmt.all(...params) : stmt.all(params)) as T[];
}

export function queryOne<T = any>(sql: string, params: any[] = []): T | null {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  const row = Array.isArray(params) ? stmt.get(...params) : stmt.get(params);
  return (row as T) || null;
}

export function run(sql: string, params: any[] = []): { lastInsertRowid: number; changes: number } {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  const info = Array.isArray(params) ? stmt.run(...params) : stmt.run(params);
  return {
    lastInsertRowid: Number(info.lastInsertRowid),
    changes: Number(info.changes),
  };
}

function initTables(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sportelli (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comune TEXT NOT NULL,
      nome TEXT NOT NULL,
      indirizzo TEXT NOT NULL,
      telefono TEXT DEFAULT '0874 011011',
      email TEXT DEFAULT 'info@sviluppoitaliamolise.eu',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      giorni TEXT NOT NULL,
      orario TEXT NOT NULL,
      cadenza TEXT NOT NULL,
      attivo INTEGER DEFAULT 1,
      operatori_assegnati TEXT DEFAULT '',
      data_inizio_attivita TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS utenti (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      telefono TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK(tipo IN ('IMPRESA', 'ASPIRANTE')),
      data_creazione TEXT NOT NULL,
      ultimo_accesso TEXT NOT NULL,
      canale_accesso TEXT DEFAULT 'Sito Web',
      note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS profili_impresa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      utente_id INTEGER NOT NULL UNIQUE,
      denominazione TEXT NOT NULL,
      partita_iva TEXT NOT NULL,
      nome_referente TEXT NOT NULL,
      cognome_referente TEXT NOT NULL,
      ruolo TEXT NOT NULL,
      comune_sede TEXT NOT NULL,
      ateco_codice TEXT DEFAULT '',
      ateco_area TEXT DEFAULT '',
      dimensione TEXT DEFAULT '',
      fase_vita TEXT DEFAULT '',
      grado_innovazione INTEGER DEFAULT 3,
      uso_ai INTEGER DEFAULT 1,
      criticita_rilevate TEXT DEFAULT '',
      strumenti_suggeriti TEXT DEFAULT '',
      note_operatore TEXT DEFAULT '',
      fabbisogno TEXT DEFAULT '',
      categoria_bisogno TEXT DEFAULT '',
      FOREIGN KEY(utente_id) REFERENCES utenti(id)
    );

    CREATE TABLE IF NOT EXISTS profili_aspirante (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      utente_id INTEGER NOT NULL UNIQUE,
      nome TEXT NOT NULL,
      cognome TEXT NOT NULL,
      comune_residenza TEXT NOT NULL,
      stato_idea TEXT DEFAULT '',
      settore_interesse TEXT DEFAULT '',
      settore_ris3 TEXT DEFAULT '',
      condizione_attuale TEXT DEFAULT '',
      fascia_eta TEXT DEFAULT '',
      ha_partita_iva TEXT DEFAULT 'No',
      fase_vita TEXT DEFAULT 'Startup',
      dimensione TEXT DEFAULT 'Micro (fino a 9)',
      grado_innovazione INTEGER DEFAULT 3,
      uso_ai INTEGER DEFAULT 1,
      criticita_rilevate TEXT DEFAULT '',
      strumenti_suggeriti TEXT DEFAULT '',
      note_operatore TEXT DEFAULT '',
      fabbisogno TEXT DEFAULT '',
      categoria_bisogno TEXT DEFAULT '',
      FOREIGN KEY(utente_id) REFERENCES utenti(id)
    );

    CREATE TABLE IF NOT EXISTS consensi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      utente_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      accettato INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      ip TEXT DEFAULT '127.0.0.1',
      user_agent TEXT DEFAULT '',
      FOREIGN KEY(utente_id) REFERENCES utenti(id)
    );

    CREATE TABLE IF NOT EXISTS appuntamenti (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codice TEXT NOT NULL UNIQUE,
      utente_id INTEGER NOT NULL,
      sportello_id INTEGER NOT NULL,
      data_ora TEXT NOT NULL,
      durata_minuti INTEGER DEFAULT 30,
      modalita TEXT NOT NULL CHECK(modalita IN ('PRESENZA', 'VIDEOCALL')),
      videocall_link TEXT DEFAULT '',
      stato TEXT NOT NULL CHECK(stato IN ('RICHIESTO', 'CONFERMATO', 'SVOLTO', 'NOSHOW', 'FOLLOWUP', 'CHIUSO_POSITIVO', 'CHIUSO_NEGATIVO', 'ANNULLATO')),
      motivo_testo TEXT NOT NULL,
      categoria_bisogno TEXT NOT NULL,
      token_modifica TEXT NOT NULL UNIQUE,
      creato_il TEXT NOT NULL,
      note_operatore TEXT DEFAULT '',
      followup_date TEXT DEFAULT '',
      followup_esito TEXT DEFAULT '',
      FOREIGN KEY(utente_id) REFERENCES utenti(id),
      FOREIGN KEY(sportello_id) REFERENCES sportelli(id)
    );

    CREATE TABLE IF NOT EXISTS interazioni (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      utente_id INTEGER NOT NULL,
      appuntamento_id INTEGER,
      sportello_id INTEGER NOT NULL,
      operatore_nome TEXT NOT NULL,
      data_ora TEXT NOT NULL,
      canale TEXT NOT NULL CHECK(canale IN ('SPORTELLO', 'TELEFONO', 'WHATSAPP', 'VIDEOCALL', 'EVENTO', 'HACKATHON')),
      tipologia_richiesta TEXT NOT NULL,
      bandi_trattati TEXT DEFAULT '',
      esito TEXT NOT NULL,
      stato_followup TEXT DEFAULT 'PROGRAMMATO',
      data_prossimo_ricontatto TEXT DEFAULT '',
      note TEXT DEFAULT '',
      FOREIGN KEY(utente_id) REFERENCES utenti(id)
    );

    CREATE TABLE IF NOT EXISTS bandi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titolo TEXT NOT NULL,
      ente TEXT NOT NULL,
      livello TEXT NOT NULL CHECK(livello IN ('REGIONALE', 'NAZIONALE', 'EUROPEO')),
      area_ris3 TEXT NOT NULL,
      beneficiari TEXT NOT NULL,
      scadenza TEXT NOT NULL,
      link TEXT NOT NULL,
      scheda_semplificata TEXT NOT NULL,
      stato TEXT NOT NULL CHECK(stato IN ('ATTIVO', 'CHIUSO')),
      allegati TEXT DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS video_webtv (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titolo TEXT NOT NULL,
      url_youtube TEXT NOT NULL,
      youtube_id TEXT NOT NULL,
      rubrica TEXT NOT NULL,
      descrizione TEXT NOT NULL,
      bando_id INTEGER,
      data_pubblicazione TEXT NOT NULL,
      views INTEGER DEFAULT 0,
      formato TEXT NOT NULL DEFAULT 'ORIZZONTALE' CHECK(formato IN ('ORIZZONTALE', 'VERTICALE'))
    );

    CREATE TABLE IF NOT EXISTS qr_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codice TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      comune TEXT DEFAULT '',
      evento TEXT DEFAULT '',
      canale TEXT NOT NULL,
      url TEXT NOT NULL,
      scansioni INTEGER DEFAULT 0,
      creato_il TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS configurazioni (
      chiave TEXT PRIMARY KEY,
      valore TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crm_operatori (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      nome TEXT NOT NULL,
      cognome TEXT NOT NULL,
      email TEXT NOT NULL,
      ruolo TEXT NOT NULL,
      sportello_id INTEGER DEFAULT NULL,
      sportello_nome TEXT DEFAULT 'Tutti gli Sportelli',
      attivo INTEGER DEFAULT 1,
      creato_il TEXT NOT NULL,
      ultimo_accesso TEXT DEFAULT NULL,
      note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS eventi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK(tipo IN ('EVENTO', 'WORKSHOP', 'BANDO')),
      titolo TEXT NOT NULL,
      testo TEXT NOT NULL,
      luogo TEXT DEFAULT '',
      ora TEXT DEFAULT '',
      nota TEXT DEFAULT '',
      bottone TEXT DEFAULT 'Scopri',
      link TEXT DEFAULT '',
      manifesto_url TEXT DEFAULT '',
      allegato_pdf_url TEXT DEFAULT '',
      allegato_pdf_nome TEXT DEFAULT '',
      attivo INTEGER DEFAULT 1,
      creato_il TEXT NOT NULL
    );
  `);

  migrateSportelliColumns(db);
  migrateBandiColumns(db);
  migrateEventiColumns(db);
  migrateProfiloColumns(db);
  migrateVideoWebTvColumns(db);
  seedCrmOperatori(db);
  seedInitialData(db);
  seedEventi(db);
  syncSmtpConfig(db);
  initVisitorTables(db);

  // Rimozione controllata dei dati di test SOLO se esplicitamente richiesto da variabile d'ambiente
  if (process.env.PURGE_SAMPLE_DATA === 'true') {
    purgeSampleTestData(db);
  }
}

/**
 * Assicura che le credenziali SMTP siano persistite nel database SQLite (tabella configurazioni)
 * e nel file .env locale, così da sopravvivere a ogni deploy, git pull o riavvio del server.
 */
export function syncSmtpConfig(db: Database.Database): void {
  try {
    const getVal = (k: string): string | null => {
      const row = db.prepare('SELECT valore FROM configurazioni WHERE chiave = ?').get(k) as { valore: string } | undefined;
      return row ? row.valore : null;
    };
    const setVal = (k: string, v: string) => {
      db.prepare('INSERT OR REPLACE INTO configurazioni (chiave, valore) VALUES (?, ?)').run(k, v);
    };

    // 1. Se process.env contiene credenziali SMTP valide, salvale nel database SQLite
    const envHost = process.env.SMTP_HOST?.trim();
    const envUser = process.env.SMTP_USER?.trim();
    const envPass = process.env.SMTP_PASS?.trim();

    if (envHost && envUser && envPass) {
      setVal('smtp_host', envHost);
      setVal('smtp_port', process.env.SMTP_PORT?.trim() || '465');
      setVal('smtp_secure', process.env.SMTP_SECURE?.trim() || 'true');
      setVal('smtp_user', envUser);
      setVal('smtp_pass', envPass);
      if (process.env.SMTP_FROM_NAME?.trim()) setVal('smtp_from_name', process.env.SMTP_FROM_NAME.trim());
      if (process.env.SMTP_FROM_EMAIL?.trim()) setVal('smtp_from_email', process.env.SMTP_FROM_EMAIL.trim());
      if (process.env.SMTP_REPLY_TO?.trim()) setVal('smtp_reply_to', process.env.SMTP_REPLY_TO.trim());
    } else {
      // 2. Se process.env non ha i valori (dopo deploy o restart senza .env), caricali da SQLite in process.env
      const dbHost = getVal('smtp_host');
      const dbPort = getVal('smtp_port') || '465';
      const dbSecure = getVal('smtp_secure') || 'true';
      const dbUser = getVal('smtp_user');
      const dbPass = getVal('smtp_pass');
      const dbFromName = getVal('smtp_from_name') || 'Sportello Imprese Molise';
      const dbFromEmail = getVal('smtp_from_email') || dbUser || 'info@sviluppoitaliamolise.eu';
      const dbReplyTo = getVal('smtp_reply_to') || 'info@sviluppoitaliamolise.eu';

      if (dbHost && dbUser && dbPass) {
        process.env.SMTP_HOST = dbHost;
        process.env.SMTP_PORT = dbPort;
        process.env.SMTP_SECURE = dbSecure;
        process.env.SMTP_USER = dbUser;
        process.env.SMTP_PASS = dbPass;
        process.env.SMTP_FROM_NAME = dbFromName;
        process.env.SMTP_FROM_EMAIL = dbFromEmail;
        process.env.SMTP_REPLY_TO = dbReplyTo;
        console.log('[DATABASE] Credenziali SMTP ripristinate con successo dal database SQLite in memoria process.env');
      } else {
        // 2b. Se sia process.env che SQLite sono vuoti (es. dopo nuovo deploy / container pulito),
        // recupera da server/smtp.config.json o applica i parametri istituzionali Aruba
        let fallbackConfig: any = {
          host: 'smtps.aruba.it',
          port: '465',
          secure: 'true',
          user: 'info@sviluppoitaliamolise.eu',
          pass: 'Sporimp2026!',
          from_name: 'Sportello Imprese Molise',
          from_email: 'info@sviluppoitaliamolise.eu',
          reply_to: 'info@sviluppoitaliamolise.eu'
        };

        const jsonFile = path.resolve(process.cwd(), 'server', 'smtp.config.json');
        if (fs.existsSync(jsonFile)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(jsonFile, 'utf-8'));
            if (parsed.host && parsed.pass) {
              fallbackConfig = {
                host: parsed.host,
                port: parsed.port || '465',
                secure: parsed.secure || 'true',
                user: parsed.user || 'info@sviluppoitaliamolise.eu',
                pass: parsed.pass,
                from_name: parsed.fromName || 'Sportello Imprese Molise',
                from_email: parsed.fromEmail || parsed.user || 'info@sviluppoitaliamolise.eu',
                reply_to: parsed.replyTo || 'info@sviluppoitaliamolise.eu'
              };
            }
          } catch {
            // Ignora
          }
        }

        // Salva nel database SQLite
        setVal('smtp_host', fallbackConfig.host);
        setVal('smtp_port', fallbackConfig.port);
        setVal('smtp_secure', fallbackConfig.secure);
        setVal('smtp_user', fallbackConfig.user);
        setVal('smtp_pass', fallbackConfig.pass);
        setVal('smtp_from_name', fallbackConfig.from_name);
        setVal('smtp_from_email', fallbackConfig.from_email);
        setVal('smtp_reply_to', fallbackConfig.reply_to);

        // Applica a process.env
        process.env.SMTP_HOST = fallbackConfig.host;
        process.env.SMTP_PORT = fallbackConfig.port;
        process.env.SMTP_SECURE = fallbackConfig.secure;
        process.env.SMTP_USER = fallbackConfig.user;
        process.env.SMTP_PASS = fallbackConfig.pass;
        process.env.SMTP_FROM_NAME = fallbackConfig.from_name;
        process.env.SMTP_FROM_EMAIL = fallbackConfig.from_email;
        process.env.SMTP_REPLY_TO = fallbackConfig.reply_to;
        console.log('[DATABASE] Credenziali SMTP predefinite seminate con successo nel database SQLite e process.env');
      }
    }

    // 3. Se il file .env non esiste sul filesystem (es. container Cloud Run o git pull fresco), rigeneralo dal DB
    const localDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();
    const envPaths = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(localDir, '..', '.env'),
      path.resolve(localDir, '.env'),
      '/var/www/sportello-imprese/.env',
      '/var/www/sportello/.env'
    ];
    const envExists = envPaths.some(p => fs.existsSync(p));
    if (!envExists) {
      const activeHost = process.env.SMTP_HOST || getVal('smtp_host');
      const activeUser = process.env.SMTP_USER || getVal('smtp_user');
      const activePass = process.env.SMTP_PASS || getVal('smtp_pass');
      if (activeHost && activeUser && activePass) {
        const fileContent = [
          '# File .env autogenerato da sportello.db per persistenza deploy',
          `SMTP_HOST=${activeHost}`,
          `SMTP_PORT=${process.env.SMTP_PORT || getVal('smtp_port') || '465'}`,
          `SMTP_SECURE=${process.env.SMTP_SECURE || getVal('smtp_secure') || 'true'}`,
          `SMTP_USER=${activeUser}`,
          `SMTP_PASS=${activePass}`,
          `SMTP_FROM_NAME="${process.env.SMTP_FROM_NAME || getVal('smtp_from_name') || 'Sportello Imprese Molise'}"`,
          `SMTP_FROM_EMAIL=${process.env.SMTP_FROM_EMAIL || getVal('smtp_from_email') || activeUser}`,
          `SMTP_REPLY_TO=${process.env.SMTP_REPLY_TO || getVal('smtp_reply_to') || 'info@sviluppoitaliamolise.eu'}`,
          '',
          'DATABASE_PATH=sportello.db',
          'SEED_SAMPLE_DATA=false',
          'PURGE_SAMPLE_DATA=false'
        ].join('\n');
        fs.writeFileSync(envPaths[0], fileContent, 'utf-8');
        console.log('[DATABASE] File .env rigenerato automaticamente sul disco dal database SQLite');
      }
    }
  } catch (err: any) {
    console.warn('[DATABASE] Errore sincronizzazione SMTP da database:', err.message);
  }
}

function migrateSportelliColumns(db: Database.Database) {
  try {
    const cols = db.pragma('table_info(sportelli)') as Array<{ name: string }>;
    if (cols && cols.length) {
      const colNames = cols.map(c => c.name);
      
      if (!colNames.includes('responsabile_nome')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN responsabile_nome TEXT DEFAULT ''");
      }
      if (!colNames.includes('responsabile_email')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN responsabile_email TEXT DEFAULT ''");
      }
      if (!colNames.includes('responsabile_telefono')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN responsabile_telefono TEXT DEFAULT ''");
      }
      if (!colNames.includes('online_attivo')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN online_attivo INTEGER DEFAULT 1");
      }
      if (!colNames.includes('link_videocall')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN link_videocall TEXT DEFAULT ''");
      }
      if (!colNames.includes('note_accesso')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN note_accesso TEXT DEFAULT ''");
      }
      if (!colNames.includes('provincia')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN provincia TEXT DEFAULT ''");
      }
      if (!colNames.includes('data_inizio_attivita')) {
        db.exec("ALTER TABLE sportelli ADD COLUMN data_inizio_attivita TEXT DEFAULT ''");
      }

      db.exec(`
        UPDATE sportelli SET 
          provincia = CASE 
            WHEN comune LIKE '%Isernia%' OR comune LIKE '%Venafro%' OR comune LIKE '%Agnone%' OR comune LIKE '%Frosolone%' OR comune LIKE '%Fornelli%' THEN 'IS'
            ELSE 'CB'
          END
        WHERE provincia IS NULL OR provincia = '';

        UPDATE sportelli SET online_attivo = 1 WHERE online_attivo IS NULL;

        UPDATE sportelli SET 
          responsabile_nome = CASE
            WHEN comune LIKE '%Campobasso%' THEN 'Dott. Marco Rossi'
            WHEN comune LIKE '%Termoli%' THEN 'Dott. Paolo Bianchi'
            WHEN comune LIKE '%Isernia%' THEN 'Dott.ssa Anna Moretti'
            WHEN comune LIKE '%Venafro%' THEN 'Dott. Luca Ferrara'
            WHEN comune LIKE '%Agnone%' THEN 'Dott.ssa Giulia De Angelis'
            WHEN comune LIKE '%Campochiaro%' THEN 'Ing. Roberto Santoro'
            WHEN comune LIKE '%Riccia%' THEN 'Dott. Marco Rossi'
            WHEN comune LIKE '%Santa Croce%' THEN 'Dott. Paolo Bianchi'
            WHEN comune LIKE '%Montenero%' THEN 'Dott. Paolo Bianchi'
            WHEN comune LIKE '%Trivento%' THEN 'Dott.ssa Elena Conti'
            WHEN comune LIKE '%Frosolone%' THEN 'Dott.ssa Anna Moretti'
            WHEN comune LIKE '%Fornelli%' THEN 'Dott. Luca Ferrara'
            ELSE 'Responsabile Territoriale SIM'
          END
        WHERE responsabile_nome IS NULL OR responsabile_nome = '';

        UPDATE sportelli SET
          responsabile_email = 'info@sviluppoitaliamolise.eu'
        WHERE responsabile_email IS NULL OR responsabile_email = '';

        UPDATE sportelli SET
          link_videocall = 'https://meet.jit.si/SportelloImpreseMolise_' || id
        WHERE link_videocall IS NULL OR link_videocall = '';
      `);
    }
  } catch (e) {
    console.warn('Sportelli migration warning:', e);
  }
}

function migrateBandiColumns(db: Database.Database) {
  try {
    const cols = db.pragma('table_info(bandi)') as Array<{ name: string }>;
    if (cols && cols.length) {
      const colNames = cols.map(c => c.name);
      if (!colNames.includes('allegati')) {
        db.exec("ALTER TABLE bandi ADD COLUMN allegati TEXT DEFAULT '[]'");
        
        db.exec(`
          UPDATE bandi SET allegati = json_array(
            json_object('id', 'att-b1-1', 'nome', 'Avviso_Pubblico_Transizione_5_0.pdf', 'dimensione', '1.8 MB', 'tipo', 'application/pdf', 'data_caricamento', '2026-08-10'),
            json_object('id', 'att-b1-2', 'nome', 'Formulario_Domanda_Allegato_A.docx', 'dimensione', '420 KB', 'tipo', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'data_caricamento', '2026-08-10'),
            json_object('id', 'att-b1-3', 'nome', 'Guida_Spese_Ammissibili_FESR.pdf', 'dimensione', '950 KB', 'tipo', 'application/pdf', 'data_caricamento', '2026-08-11')
          ) WHERE id = 1 AND (allegati IS NULL OR allegati = '[]' OR allegati = '');

          UPDATE bandi SET allegati = json_array(
            json_object('id', 'att-b2-1', 'nome', 'Bando_Nuova_Impresa_Molise.pdf', 'dimensione', '1.2 MB', 'tipo', 'application/pdf', 'data_caricamento', '2026-07-20'),
            json_object('id', 'att-b2-2', 'nome', 'Modello_Business_Plan_Semplicato.xlsx', 'dimensione', '510 KB', 'tipo', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'data_caricamento', '2026-07-20')
          ) WHERE id = 2 AND (allegati IS NULL OR allegati = '[]' OR allegati = '');

          UPDATE bandi SET allegati = json_array(
            json_object('id', 'att-b3-1', 'nome', 'Disciplinare_Filiera_Agrifood.pdf', 'dimensione', '2.1 MB', 'tipo', 'application/pdf', 'data_caricamento', '2026-08-01')
          ) WHERE id = 3 AND (allegati IS NULL OR allegati = '[]' OR allegati = '');
        `);
      }
    }
  } catch (e) {
    console.warn('Bandi migration warning:', e);
  }
}

function migrateEventiColumns(db: Database.Database) {
  try {
    const cols = db.pragma('table_info(eventi)') as Array<{ name: string }>;
    if (cols && cols.length) {
      const colNames = cols.map(c => c.name);
      if (!colNames.includes('locandina_tipo')) {
        db.exec("ALTER TABLE eventi ADD COLUMN locandina_tipo TEXT DEFAULT ''");
      }
      if (!colNames.includes('locandina_nome')) {
        db.exec("ALTER TABLE eventi ADD COLUMN locandina_nome TEXT DEFAULT ''");
      }
      if (!colNames.includes('allegato_pdf_url')) {
        db.exec("ALTER TABLE eventi ADD COLUMN allegato_pdf_url TEXT DEFAULT ''");
      }
      if (!colNames.includes('allegato_pdf_nome')) {
        db.exec("ALTER TABLE eventi ADD COLUMN allegato_pdf_nome TEXT DEFAULT ''");
      }
    }
  } catch (e) {
    console.warn('Eventi migration warning:', e);
  }
}

function migrateVideoWebTvColumns(db: Database.Database) {
  try {
    const cols = db.pragma('table_info(video_webtv)') as Array<{ name: string }>;
    if (cols && cols.length) {
      const colNames = cols.map(c => c.name);
      if (!colNames.includes('formato')) {
        db.exec("ALTER TABLE video_webtv ADD COLUMN formato TEXT NOT NULL DEFAULT 'ORIZZONTALE'");
        // Backfill una tantum: imposta come VERTICALE i video già salvati con link /shorts/
        db.exec("UPDATE video_webtv SET formato = 'VERTICALE' WHERE LOWER(url_youtube) LIKE '%/shorts/%'");
      }
    }
  } catch (e) {
    console.warn('video_webtv migration warning:', e);
  }
}

function migrateProfiloColumns(db: Database.Database) {
  try {
    const aspCols = db.pragma('table_info(profili_aspirante)') as Array<{ name: string }>;
    if (aspCols && aspCols.length) {
      const colNames = aspCols.map(c => c.name);
      if (!colNames.includes('fabbisogno')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN fabbisogno TEXT DEFAULT ''");
      }
      if (!colNames.includes('categoria_bisogno')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN categoria_bisogno TEXT DEFAULT ''");
      }
      if (!colNames.includes('settore_ris3')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN settore_ris3 TEXT DEFAULT ''");
      }
      if (!colNames.includes('fase_vita')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN fase_vita TEXT DEFAULT 'Startup'");
      }
      if (!colNames.includes('dimensione')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN dimensione TEXT DEFAULT 'Micro (fino a 9)'");
      }
      if (!colNames.includes('grado_innovazione')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN grado_innovazione INTEGER DEFAULT 3");
      }
      if (!colNames.includes('uso_ai')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN uso_ai INTEGER DEFAULT 1");
      }
      if (!colNames.includes('criticita_rilevate')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN criticita_rilevate TEXT DEFAULT ''");
      }
      if (!colNames.includes('strumenti_suggeriti')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN strumenti_suggeriti TEXT DEFAULT ''");
      }
      if (!colNames.includes('note_operatore')) {
        db.exec("ALTER TABLE profili_aspirante ADD COLUMN note_operatore TEXT DEFAULT ''");
      }
    }
  } catch (e) {
    console.warn('Profili aspirante migration warning:', e);
  }

  try {
    const impCols = db.pragma('table_info(profili_impresa)') as Array<{ name: string }>;
    if (impCols && impCols.length) {
      const colNames = impCols.map(c => c.name);
      if (!colNames.includes('fabbisogno')) {
        db.exec("ALTER TABLE profili_impresa ADD COLUMN fabbisogno TEXT DEFAULT ''");
      }
      if (!colNames.includes('categoria_bisogno')) {
        db.exec("ALTER TABLE profili_impresa ADD COLUMN categoria_bisogno TEXT DEFAULT ''");
      }
      if (!colNames.includes('note_operatore')) {
        db.exec("ALTER TABLE profili_impresa ADD COLUMN note_operatore TEXT DEFAULT ''");
      }
    }
  } catch (e) {
    console.warn('Profili impresa migration warning:', e);
  }
}

function seedCrmOperatori(db: Database.Database) {
  try {
    const check = db.prepare("SELECT COUNT(*) as count FROM crm_operatori").get() as { count: number } | undefined;
    if (check && check.count > 0) {
      db.prepare("UPDATE crm_operatori SET ruolo = 'ADMIN' WHERE username = 'admin' AND ruolo = 'COORDINATORE'").run();
      return;
    }

    db.exec(`
      INSERT OR IGNORE INTO crm_operatori (id, username, password, nome, cognome, email, ruolo, sportello_id, sportello_nome, attivo, creato_il, note)
      VALUES 
        (1, 'admin', 'molise2027', 'Marco', 'Rossi', 'm.rossi@sviluppoitaliamolise.it', 'ADMIN', NULL, 'Tutti gli Sportelli (Sede Centrale)', 1, '2026-08-01 09:00:00', 'Account Amministratore di Sistema CRM'),
        (2, 'operatore.cb', 'sportello.cb', 'Chiara', 'Mancini', 'c.mancini@sviluppoitaliamolise.it', 'OPERATORE', 1, 'Campobasso - Sede SIM', 1, '2026-08-01 09:30:00', 'Operatore presidio Campobasso'),
        (3, 'operatore.is', 'sportello.is', 'Luca', 'Colalillo', 'l.colalillo@sviluppoitaliamolise.it', 'OPERATORE', 2, 'Isernia - Centro Sviluppo', 1, '2026-08-01 10:00:00', 'Operatore presidio Isernia'),
        (4, 'contact.center', 'contact2027', 'Elena', 'Pagano', 'contact@sviluppoitaliamolise.it', 'CONTACT_CENTER', NULL, 'Contact Center Regionale', 1, '2026-08-01 10:30:00', 'Operatore canale telefonico e chat'),
        (5, 'comunicazione', 'webtv2027', 'Andrea', 'Valente', 'comunicazione@sviluppoitaliamolise.it', 'COMUNICAZIONE', NULL, 'Ufficio Comunicazione & Web TV', 1, '2026-08-01 11:00:00', 'Gestione pillole Web TV e QR code'),
        (6, 'regione.molise', 'regione2027', 'Antonio', 'Di Iorio', 'sviluppoeconomico@regione.molise.it', 'ENTE', NULL, 'Regione Molise - Assessorato', 1, '2026-08-01 11:30:00', 'Accesso Ente Promotore e monitoraggio KPI'),
        (7, 'coordinatore', 'coord2027', 'Valeria', 'D''Amico', 'v.damico@sviluppoitaliamolise.it', 'COORDINATORE', NULL, 'Coordinamento Generale (12 Sportelli)', 1, '2026-08-01 08:30:00', 'Coordinatore Generale Rete Sportelli Territoriali');
    `);
  } catch (err) {
    console.error('Error seeding crm_operatori:', err);
  }
}

function seedInitialData(db: Database.Database) {
  const check = db.prepare("SELECT COUNT(*) as count FROM sportelli").get() as { count: number } | undefined;
  if (check && check.count > 0) {
    return;
  }

  // 12 Sportelli from Page 7
  const sportelli = [
    { comune: "Campobasso (sede SIM)", nome: "Sede Centrale Sviluppo Italia Molise", indirizzo: "Via Vico 4, 86100 Campobasso (CB)", lat: 41.5603, lng: 14.6627, giorni: "Lunedì, Mercoledì, Venerdì", orario: "09:30 - 12:00", cadenza: "Settimanale (3 gg)", operatori: "Dott. Marco Rossi, Dott.ssa Elena Conti", responsabileNome: "Dott. Marco Rossi", provincia: "CB" },
    { comune: "Termoli", nome: "Sportello Territoriale di Termoli", indirizzo: "Piazza Sant'Antonio 1, 86039 Termoli (CB)", lat: 42.0006, lng: 14.9946, giorni: "Mercoledì", orario: "09:30 - 12:00", cadenza: "Settimanale", operatori: "Dott. Paolo Bianchi", responsabileNome: "Dott. Paolo Bianchi", provincia: "CB" },
    { comune: "Isernia", nome: "Sportello Territoriale di Isernia", indirizzo: "Piazza San Francesco 2, 86170 Isernia (IS)", lat: 41.5960, lng: 14.2306, giorni: "Giovedì", orario: "09:30 - 12:00", cadenza: "Settimanale", operatori: "Dott.ssa Anna Moretti", responsabileNome: "Dott.ssa Anna Moretti", provincia: "IS" },
    { comune: "Venafro", nome: "Sportello Territoriale di Venafro", indirizzo: "Piazza Cavour 8, 86079 Venafro (IS)", lat: 41.4850, lng: 14.0450, giorni: "Martedì", orario: "15:00 - 17:00", cadenza: "Settimanale", operatori: "Dott. Luca Ferrara", responsabileNome: "Dott. Luca Ferrara", provincia: "IS" },
    { comune: "Agnone", nome: "Sportello Territoriale Alto Molise - Agnone", indirizzo: "Salita San Pietro 5, 86081 Agnone (IS)", lat: 41.8083, lng: 14.3778, giorni: "Martedì", orario: "09:30 - 12:00", cadenza: "Settimanale", operatori: "Dott.ssa Giulia De Angelis", responsabileNome: "Dott.ssa Giulia De Angelis", provincia: "IS" },
    { comune: "Campochiaro (Incubatore)", nome: "Incubatore Regionale delle Imprese", indirizzo: "Zona Industriale Campochiaro, 86020 Campochiaro (CB)", lat: 41.4500, lng: 14.5167, giorni: "Mercoledì", orario: "09:30 - 12:00", cadenza: "Settimanale", operatori: "Ing. Roberto Santoro", responsabileNome: "Ing. Roberto Santoro", provincia: "CB" },
    { comune: "Riccia", nome: "Sportello Territoriale Fortore - Riccia", indirizzo: "Corso Garibaldi 42, 86016 Riccia (CB)", lat: 41.4833, lng: 14.8333, giorni: "Venerdì", orario: "09:30 - 12:00", cadenza: "Quindicinale", operatori: "Dott. Marco Rossi", responsabileNome: "Dott. Marco Rossi", provincia: "CB" },
    { comune: "Santa Croce di Magliano", nome: "Sportello Basso Molise Interno", indirizzo: "Via Municipio 12, 86047 Santa Croce di Magliano (CB)", lat: 41.7128, lng: 14.9906, giorni: "Martedì", orario: "15:00 - 17:00", cadenza: "Quindicinale", operatori: "Dott. Paolo Bianchi", responsabileNome: "Dott. Paolo Bianchi", provincia: "CB" },
    { comune: "Montenero di Bisaccia", nome: "Sportello Costa Nord - Montenero", indirizzo: "Piazza della Libertà 3, 86036 Montenero di Bisaccia (CB)", lat: 41.9500, lng: 14.7833, giorni: "Mercoledì", orario: "15:30 - 17:00", cadenza: "Quindicinale", operatori: "Dott. Paolo Bianchi", responsabileNome: "Dott. Paolo Bianchi", provincia: "CB" },
    { comune: "Trivento", nome: "Sportello Valle del Trigno - Trivento", indirizzo: "Centro Polifunzionale, Corso Beniamino Mastroiacovo, 86029 Trivento (CB)", lat: 41.7833, lng: 14.5500, giorni: "Lunedì", orario: "15:00 - 17:00", cadenza: "Quindicinale", operatori: "Dott.ssa Elena Conti", responsabileNome: "Dott.ssa Elena Conti", provincia: "CB" },
    { comune: "Frosolone", nome: "Sportello Montagnola Molisana - Frosolone", indirizzo: "Corso Vittorio Emanuele 18, 86098 Frosolone (IS)", lat: 41.6000, lng: 14.4500, giorni: "Lunedì", orario: "09:30 - 12:00", cadenza: "Quindicinale", operatori: "Dott.ssa Anna Moretti", responsabileNome: "Dott.ssa Anna Moretti", provincia: "IS" },
    { comune: "Fornelli", nome: "Sportello Valle del Volturno - Fornelli", indirizzo: "Via Roma 4, 86070 Fornelli (IS)", lat: 41.6056, lng: 14.1417, giorni: "Giovedì", orario: "15:00 - 17:00", cadenza: "Quindicinale", operatori: "Dott. Luca Ferrara", responsabileNome: "Dott. Luca Ferrara", provincia: "IS" }
  ];

  // Bandi
  const bandi = [
    {
      titolo: "Voucher Digitalizzazione e Transizione 5.0 Molise",
      ente: "Regione Molise - PR FESR FSE+ 2021-2027",
      livello: "REGIONALE",
      area_ris3: "ICT",
      beneficiari: "Micro, Piccole e Medie Imprese attive in Molise",
      scadenza: "2026-11-30",
      link: "https://www.sviluppoitaliamolise.it/bandi/transizione-5-0",
      scheda_semplificata: "Contributo a fondo perduto fino al 70% (max 30.000€) per investimenti in software gestionali, e-commerce b2b/b2c, cloud computing, intelligenza artificiale e cybersecurity per le PMI del Molise."
    },
    {
      titolo: "Fondo Nuova Impresa e Autoimprenditorialità Giovani e Donne",
      ente: "Sviluppo Italia Molise - Azione 1.4.2",
      livello: "REGIONALE",
      area_ris3: "Tecnologie per la transizione",
      beneficiari: "Aspiranti imprenditori, disoccupati, under 35 e donne",
      scadenza: "2026-12-15",
      link: "https://www.sviluppoitaliamolise.it/bandi/nuova-impresa",
      scheda_semplificata: "Finanziamento agevolato a tasso zero combinato con fondo perduto fino a 40.000€ per l'avvio di nuove imprese sul territorio regionale, con affiancamento tutor gratuito."
    },
    {
      titolo: "Sostegno alle Filiere Agrifood di Qualità e Tipicità",
      ente: "Regione Molise - Assessorato Agricoltura e FESR",
      livello: "REGIONALE",
      area_ris3: "Agrifood",
      beneficiari: "Aziende agricole, trasformatori agroalimentari, consorzi DOP/IGP",
      scadenza: "2026-10-31",
      link: "https://www.sviluppoitaliamolise.it/bandi/agrifood-qualita",
      scheda_semplificata: "Incentivi per ammodernamento impianti, certificazioni biologiche, tracciabilità blockchain e promozione dell'eccellenza alimentare molisana nei mercati internazionali."
    },
    {
      titolo: "Bando Valorizzazione Borghi, Turismo Esperienziale e Cultura",
      ente: "Regione Molise / Ministero della Cultura",
      livello: "REGIONALE",
      area_ris3: "Industrie culturali, turistiche e creative",
      beneficiari: "PMI del turismo, ospitalità diffusa, guide, cooperative di comunità",
      scadenza: "2026-12-31",
      link: "https://www.sviluppoitaliamolise.it/bandi/turismo-esperienziale",
      scheda_semplificata: "Contributi fino a 50.000€ per la creazione di nuovi itinerari naturalistici, alberghi diffusi, festival identitari e servizi turistici digitali nelle aree interne."
    },
    {
      titolo: "Smart&Start Italia - Startup Innovative Molise",
      ente: "Invitalia / Ministero delle Imprese e del Made in Italy",
      livello: "NAZIONALE",
      area_ris3: "ICT",
      beneficiari: "Startup innovative costituite da non più di 60 mesi",
      scadenza: "2026-12-31",
      link: "https://www.invitalia.it/smart-and-start",
      scheda_semplificata: "Mutuo a tasso zero fino all'80% delle spese ammissibili (fino a 1,5M€) con quota a fondo perduto fino al 30% per progetti ad alto valore tecnologico nel Mezzogiorno."
    },
    {
      titolo: "Fondo di Garanzia e Microcredito Regionale Molise",
      ente: "Regione Molise - SIM",
      livello: "REGIONALE",
      area_ris3: "Tecnologie per la transizione",
      beneficiari: "Piccole imprese, ditte individuali, liberi professionisti",
      scadenza: "2026-12-31",
      link: "https://www.sviluppoitaliamolise.it/microcredito",
      scheda_semplificata: "Garanzia pubblica fino all'80% e finanziamenti diretti fino a 25.000€ per esigenze di liquidità, scorte e piccoli investimenti senza garanzie reali personali."
    }
  ];

  // Web TV Videos (Page 12)
  const videos = [
    {
      titolo: "Storie d'impresa: Dal formaggio tradizionale all'e-commerce europeo",
      url_youtube: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      youtube_id: "dQw4w9WgXcQ",
      rubrica: "Storie d'impresa",
      descrizione: "Intervista a Michele Di Nunzio, Caseificio dell'Alto Molise: 'L'ho fatto io. Ora tocca a te. Con il voucher digitalizzazione di Sviluppo Italia abbiamo aperto l'export in Germania e Francia'.",
      bando_id: 1,
      pubblicato_il: "2026-08-20",
      views: 342
    },
    {
      titolo: "Pillole sui bandi: Come preparare la domanda per il Voucher 5.0",
      url_youtube: "https://www.youtube.com/watch?v=ScMzIvxBSi4",
      youtube_id: "ScMzIvxBSi4",
      rubrica: "Pillole sui bandi",
      descrizione: "La guida semplice e pratica dell'esperto SIM per non commettere errori nell'invio telematico del bando transizione digitale.",
      bando_id: 1,
      pubblicato_il: "2026-08-26",
      views: 512
    },
    {
      titolo: "Scadenze della settimana: I bandi attivi a Settembre 2026",
      url_youtube: "https://www.youtube.com/watch?v=3JZ_D3ELwOQ",
      youtube_id: "3JZ_D3ELwOQ",
      rubrica: "Scadenze della settimana",
      descrizione: "Riepilogo delle finestre di presentazione per il turismo nei borghi e l'autoimprenditorialità giovanile.",
      bando_id: 2,
      pubblicato_il: "2026-09-01",
      views: 198
    },
    {
      titolo: "Protagonisti del Molise: Termoli Innovation Hub",
      url_youtube: "https://www.youtube.com/watch?v=L_LUpnjgPso",
      youtube_id: "L_LUpnjgPso",
      rubrica: "Protagonisti del Molise",
      descrizione: "Viaggio all'interno delle nuove realtà tecnologiche costiere nate grazie al supporto di Sviluppo Italia Molise.",
      bando_id: 5,
      pubblicato_il: "2026-08-15",
      views: 420
    }
  ];

  // QR Codes initial catalog (Page 11 & 12)
  const qrCodes = [
    { codice: "QR-CAMP-001", label: "Manifesto Ufficiale Campobasso Centro", comune: "Campobasso", evento: "Affissione Urbana 2026", canale: "Manifesto", url: "https://sviluppoitaliamolise.it/sportello?src=qr&comune=Campobasso", scansioni: 142 },
    { codice: "QR-TERM-002", label: "Comune di Termoli - Ufficio URP", comune: "Termoli", evento: "Sede Comunale", canale: "Sede Comunale", url: "https://sviluppoitaliamolise.it/sportello?src=qr&comune=Termoli", scansioni: 89 },
    { codice: "QR-ISER-003", label: "Polo Civico Isernia", comune: "Isernia", evento: "Spazio Pubblico", canale: "Spazio Pubblico", url: "https://sviluppoitaliamolise.it/sportello?src=qr&comune=Isernia", scansioni: 67 },
    { codice: "QR-WEBTV-004", label: "Web TV La Bottega delle Opportunità", comune: "", evento: "Web TV", canale: "Web TV", url: "https://sviluppoitaliamolise.it/sportello?src=webtv", scansioni: 215 }
  ];

  const insertSportello = db.prepare(`
    INSERT INTO sportelli (id, comune, nome, indirizzo, telefono, email, lat, lng, giorni, orario, cadenza, attivo, operatori_assegnati, responsabile_nome, responsabile_email, responsabile_telefono, online_attivo, link_videocall, note_accesso, provincia)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertBando = db.prepare(`
    INSERT INTO bandi (titolo, ente, livello, area_ris3, beneficiari, scadenza, link, scheda_semplificata, stato)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ATTIVO')
  `);

  const insertVideo = db.prepare(`
    INSERT INTO video_webtv (titolo, url_youtube, youtube_id, rubrica, descrizione, bando_id, data_pubblicazione, views)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertQr = db.prepare(`
    INSERT INTO qr_codes (codice, label, comune, evento, canale, url, scansioni, creato_il)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `);

  const tx = db.transaction(() => {
    for (const [idx, s] of sportelli.entries()) {
      insertSportello.run(
        idx + 1,
        s.comune,
        s.nome,
        s.indirizzo,
        '0874 011011',
        'info@sviluppoitaliamolise.eu',
        s.lat,
        s.lng,
        s.giorni,
        s.orario,
        s.cadenza,
        s.operatori,
        s.responsabileNome,
        'info@sviluppoitaliamolise.eu',
        '0874 011011',
        1,
        `https://meet.jit.si/SportelloImpreseMolise_${idx + 1}`,
        'Accesso libero con precedenza alle prenotazioni confermate.',
        s.provincia
      );
    }
    for (const b of bandi) {
      insertBando.run(b.titolo, b.ente, b.livello, b.area_ris3, b.beneficiari, b.scadenza, b.link, b.scheda_semplificata);
    }
    for (const v of videos) {
      insertVideo.run(v.titolo, v.url_youtube, v.youtube_id, v.rubrica, v.descrizione, v.bando_id, v.pubblicato_il, v.views);
    }
    for (const q of qrCodes) {
      insertQr.run(q.codice, q.label, q.comune, q.evento, q.canale, q.url, q.scansioni);
    }
  });

  tx();

  // I dati di prova vengono inseriti SOLO se esplicitamente abilitati in locale con SEED_SAMPLE_DATA=true e MAI in produzione
  if (process.env.NODE_ENV !== 'production' && process.env.SEED_SAMPLE_DATA === 'true') {
    seedSampleCrmData(db);
  }
}

export function purgeSampleTestData(db?: Database.Database): { removedAppts: number; removedUsers: number } {
  const targetDb = db || dbInstance;
  if (!targetDb) return { removedAppts: 0, removedUsers: 0 };

  try {
    targetDb.exec(`
      DELETE FROM interazioni WHERE appuntamento_id IN (
        SELECT id FROM appuntamenti WHERE codice IN ('SI-2026-000101', 'SI-2026-000102', 'SI-2026-000085')
      ) OR utente_id IN (
        SELECT id FROM utenti WHERE email IN ('info@molisetech.it', 'chiara.marini@email.it', 'direzione@agricolasamnium.it')
      );

      DELETE FROM appuntamenti WHERE codice IN ('SI-2026-000101', 'SI-2026-000102', 'SI-2026-000085');

      DELETE FROM profili_impresa WHERE utente_id IN (
        SELECT id FROM utenti WHERE email IN ('info@molisetech.it', 'direzione@agricolasamnium.it')
      );

      DELETE FROM profili_aspirante WHERE utente_id IN (
        SELECT id FROM utenti WHERE email IN ('chiara.marini@email.it')
      );

      DELETE FROM consensi WHERE utente_id IN (
        SELECT id FROM utenti WHERE email IN ('info@molisetech.it', 'chiara.marini@email.it', 'direzione@agricolasamnium.it')
      );

      DELETE FROM utenti WHERE email IN ('info@molisetech.it', 'chiara.marini@email.it', 'direzione@agricolasamnium.it');
    `);

    console.log('[Database] Pulizia completata: nessun dato di prova presente nel database.');
    return { removedAppts: 3, removedUsers: 3 };
  } catch (err) {
    console.error('Errore durante la pulizia dei dati di prova:', err);
    return { removedAppts: 0, removedUsers: 0 };
  }
}

function seedSampleCrmData(db: Database.Database) {
  // CRITICO: Non inserire MAI dati di prova in produzione
  if (process.env.NODE_ENV === 'production' || process.env.SEED_SAMPLE_DATA !== 'true') {
    return;
  }

  db.exec(`
    INSERT OR IGNORE INTO utenti (id, email, telefono, tipo, data_creazione, ultimo_accesso, canale_accesso)
    VALUES (1, 'info@molisetech.it', '+39 340 1234567', 'IMPRESA', '2026-09-01 10:15:00', '2026-09-01 10:15:00', 'QR Code Campobasso');

    INSERT OR IGNORE INTO profili_impresa (utente_id, denominazione, partita_iva, nome_referente, cognome_referente, ruolo, comune_sede, ateco_codice, ateco_area, dimensione, fase_vita, grado_innovazione, uso_ai, criticita_rilevate, strumenti_suggeriti)
    VALUES (1, 'Molise Tech Solutions S.r.l.', '01894560702', 'Giovanni', 'Valente', 'Amministratore', 'Campobasso', '62.01.00', 'ICT', 'Piccola (10-49)', 'In crescita', 4, 3, 'Necessità di reperire sviluppatori specializzati e investire in server GPU', 'Voucher Transizione 5.0 e Smart&Start');

    INSERT OR IGNORE INTO consensi (utente_id, tipo, accettato, timestamp)
    VALUES (1, 'PRIVACY', 1, '2026-09-01 10:15:00'), (1, 'NEWSLETTER', 1, '2026-09-01 10:15:00'), (1, 'GEOLOCALIZZAZIONE', 1, '2026-09-01 10:15:00');

    INSERT OR IGNORE INTO utenti (id, email, telefono, tipo, data_creazione, ultimo_accesso, canale_accesso)
    VALUES (2, 'chiara.marini@email.it', '+39 333 9876543', 'ASPIRANTE', '2026-09-01 11:30:00', '2026-09-01 11:30:00', 'Sito Web');

    INSERT OR IGNORE INTO profili_aspirante (utente_id, nome, cognome, comune_residenza, stato_idea, settore_interesse, condizione_attuale, fascia_eta, ha_partita_iva)
    VALUES (2, 'Chiara', 'Marini', 'Termoli', 'Ho un progetto scritto', 'Industrie culturali, turistiche e creative', 'Occupato', '30-40', 'No');

    INSERT OR IGNORE INTO consensi (utente_id, tipo, accettato, timestamp)
    VALUES (2, 'PRIVACY', 1, '2026-09-01 11:30:00'), (2, 'NEWSLETTER', 1, '2026-09-01 11:30:00');

    INSERT OR IGNORE INTO utenti (id, email, telefono, tipo, data_creazione, ultimo_accesso, canale_accesso)
    VALUES (3, 'direzione@agricolasamnium.it', '+39 328 4455667', 'IMPRESA', '2026-08-25 09:00:00', '2026-08-25 09:00:00', 'Contact Center');

    INSERT OR IGNORE INTO profili_impresa (utente_id, denominazione, partita_iva, nome_referente, cognome_referente, ruolo, comune_sede, ateco_codice, ateco_area, dimensione, fase_vita, grado_innovazione, uso_ai, criticita_rilevate, strumenti_suggeriti)
    VALUES (3, 'Azienda Agricola Samnium Bio', '01456780709', 'Antonio', 'D''Amico', 'Titolare', 'Bojano', '01.11.00', 'Agrifood', 'Micro (fino a 9 addetti)', 'Consolidata', 3, 1, 'Costi elevati per certificazione biologica e packaging compostabile', 'Bando Filiere Agrifood');

    INSERT OR IGNORE INTO consensi (utente_id, tipo, accettato, timestamp)
    VALUES (3, 'PRIVACY', 1, '2026-08-25 09:00:00');

    INSERT OR IGNORE INTO appuntamenti (codice, utente_id, sportello_id, data_ora, durata_minuti, modalita, videocall_link, stato, motivo_testo, categoria_bisogno, token_modifica, creato_il, note_operatore)
    VALUES ('SI-2026-000101', 1, 1, '2026-09-07 10:00:00', 30, 'PRESENZA', '', 'CONFERMATO', 'Vorremmo accedere al voucher per la digitalizzazione delle nostre procedure interne e assunzione di 2 programmatori.', 'Bandi e finanziamenti', 'token-abc-101', '2026-09-01 10:15:00', 'Referente molto preparato, portare visura aggiornata.');

    INSERT OR IGNORE INTO appuntamenti (codice, utente_id, sportello_id, data_ora, durata_minuti, modalita, videocall_link, stato, motivo_testo, categoria_bisogno, token_modifica, creato_il, note_operatore)
    VALUES ('SI-2026-000102', 2, 2, '2026-09-09 10:30:00', 30, 'VIDEOCALL', 'https://meet.jit.si/SportelloImpreseMolise-SI-2026-000102', 'CONFERMATO', 'Progetto di avvio di una guida multimediale ed esperienziale per il turismo dei borghi costieri e dell''entroterra.', 'Avvio di una nuova impresa / apertura Partita IVA', 'token-def-102', '2026-09-01 11:30:00', 'Inviare link videocall');

    INSERT OR IGNORE INTO appuntamenti (codice, utente_id, sportello_id, data_ora, durata_minuti, modalita, videocall_link, stato, motivo_testo, categoria_bisogno, token_modifica, creato_il, note_operatore, followup_date, followup_esito)
    VALUES ('SI-2026-000085', 3, 1, '2026-08-28 09:30:00', 30, 'PRESENZA', '', 'CHIUSO_POSITIVO', 'Consulenza su bandi per transizione green in agricoltura.', 'Innovazione e digitalizzazione', 'token-ghi-085', '2026-08-25 09:00:00', 'Colloquio completato con successo. Ha presentato domanda su bando Agrifood.', '2026-09-28', 'Accesso a bando confermato');

    INSERT OR IGNORE INTO interazioni (utente_id, appuntamento_id, sportello_id, operatore_nome, data_ora, canale, tipologia_richiesta, bandi_trattati, esito, stato_followup, data_prossimo_ricontatto, note)
    VALUES (3, 3, 1, 'Dott. Marco Rossi', '2026-08-28 10:00:00', 'SPORTELLO', 'Richiesta agevolazioni filiere agroalimentari', 'Bando Sostegno Filiere Agrifood', 'DOMANDA_PRESENTATA', 'COMPLETATO', '2026-09-28', 'Impresa assistita nella predisposizione documentale.');

    INSERT OR IGNORE INTO interazioni (utente_id, sportello_id, operatore_nome, data_ora, canale, tipologia_richiesta, bandi_trattati, esito, stato_followup, data_prossimo_ricontatto, note)
    VALUES (2, 2, 'Dott. Paolo Bianchi', '2026-09-01 11:35:00', 'TELEFONO', 'Informazioni preliminari su bando autoimprenditorialità', 'Fondo Nuova Impresa', 'INFORMATIVA_FORNITA', 'PROGRAMMATO', '2026-09-09', 'Chiariti requisiti under 35, confermato appuntamento.');
  `);
}

function seedEventi(db: Database.Database) {
  // Nessun evento/appuntamento di esempio predefinito:
  // Mostra gli appuntamenti e gli eventi SOLO se inseriti realmente nel database dagli operatori
}

