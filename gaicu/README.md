# Demo: detectare incidente in multime

## Ce iti trebuie
- Telefon cu "IP Webcam" (Android), laptop, acelasi Wi-Fi
- Cont pe cluster cu GPU si Python 3.10+
- Dataset RWF-2000 (cerere la autori) + clipuri proprii cu moshpit

## 1. Instalare (laptop si cluster)
    python -m venv ~/venv && source ~/venv/bin/activate
    pip install -r requirements.txt

## 2. Test cap-coada, fara antrenare (cluster)
Daca nodurile nu au internet, descarca intai modelele de pe nodul de login:

    python -c "from huggingface_hub import snapshot_download as d; d('microsoft/xclip-base-patch32'); d('MCG-NJU/videomae-base-finetuned-kinetics')"

Apoi:

    srun --gres=gpu:1 --mem=16G --time=02:00:00 --pty bash
    source ~/venv/bin/activate
    hostname                      # retine numele nodului
    export API_TOKEN=un-secret-lung
    uvicorn server:app --host 0.0.0.0 --port 8000

## 3. Laptop
Terminal 1 (tunelul catre `/predict`, portul 8000):

    ssh -L 8000:NUME_NOD:8000 user@cluster

Terminal 2 (fereastra OpenCV, ca inainte):

    export API_TOKEN=un-secret-lung     # PowerShell: $env:API_TOKEN="..."
    python client.py http://IP_TELEFON:8080/video

Variante noi pentru `client.py`:

    python client.py --source clip.mp4 --mock      # fisier video, predictii simulate
    python client.py --source synthetic --mock     # fara camera si fara cluster
    python client.py --source http://IP:8080/video --server http://localhost:8000/predict

Fara server grafic (SSH), `client.py` ruleaza automat in mod consola si scrie
scorurile in terminal.

## 4. Interfata web locala (video in browser + alerte)
Backend-ul este `demo_app.py`: captureaza, cheama `/predict` (format neschimbat) si
serveste pagina pe **127.0.0.1:8081** (portul 8000 ramane al tunelului).

    cd ~/PinkPanic/gaicu
    source .venv/bin/activate
    export API_TOKEN=un-secret-lung
    python demo_app.py --source http://IP_TELEFON:8080/video

Deschide http://127.0.0.1:8081 . Pagina are:
- video live, scorul fiecarei clase cu pragul ei si starea camerei / serverului;
- cand o clasa de alerta trece pragul `CONSECUTIVE` ferestre la rand (si a trecut
  cooldown-ul), se salveaza incidentul si se deschide un modal cu:
  reluarea celor ~3 s inghetate, instantaneul, clasa, scorul, pragul si ora;
- butoanele **Incident confirmat** / **Alarmă falsă** scriu verdictul in `meta.json`.

Fara telefon si fara cluster (mod mock):

    python demo_app.py --mock                        # cadre sintetice
    python demo_app.py --source clip.mp4 --mock      # reluare fisier video

Alertele apar mai des daca micsorezi ciclul si cooldown-ul:

    MOCK_CYCLE=40 COOLDOWN=6 python demo_app.py --mock

Alte optiuni: `--port`, `--host`, `--ignore-existing` (nu reincarca incidentele fara
verdict de la rulari anterioare).

## 5. Incidente pe disc
Fiecare alerta scrie `alerts/<id>/`:

    alerts/20261212-165947-mosh-aee31b/
        frames/frame_000.jpg ...   # cele ~3 s inghetate la alerta (reluarea in browser)
        snapshot.jpg               # ultimul cadru al incidentului
        meta.json                  # label, score, threshold, scores, thresholds,
                                   # timestamp, frames, fps, verdict, verdict_at

Reluarea in modal foloseste cadrele JPEG (nu mp4v, care nu se reda in browser).
Incidentele cu verdict formeaza setul de date pentru fine-tuning (confirmate vs.
alarme false). `--ignore-existing` exista daca vrei o rulare "curata" fara sa stergi
arhiva; altfel incidentele fara verdict de la rularea anterioara revin in coada.

## 6. Praguri si reglaje (intr-un singur loc)
Toate in `config.py` (sau din mediu, ex. `THRESHOLD_FIGHT=0.55 COOLDOWN=10`):

    THRESHOLDS      prag pe clasa (fight, mosh, dance, normal)
    ALERT_CLASSES   clasele care pot declansa alerte (implicit fight, mosh)
    CONSECUTIVE     ferestre consecutive peste prag (3)
    COOLDOWN_SECONDS pauza dupa o alerta (20 s)
    WINDOW_SECONDS  cate secunde intra in predictie si in clip (3 s)

## 7. Date de antrenare
    data/train/{Fight,NonFight,Mosh}/
    data/val/{Fight,NonFight,Mosh}/

- Merge si doar cu Fight/NonFight; Mosh il adaugi cand ai clipuri (ideal cateva sute).
- Pune in NonFight si dans, sarit, imbratisari, ca sa reduci alarmele false.
- Clipurile din acelasi video sau eveniment stau toate in train SAU toate in val.

## 8. Antrenare
    sbatch train.sh
    squeue -u $USER
La "out of memory", pune BATCH = 2 in train.py.

## 9. Demo cu modelul tau
    MODEL_DIR=model uvicorn server:app --host 0.0.0.0 --port 8000

## 10. Evaluare
Filmeaza scene noi cu telefonul si numara incidentele ratate si alarmele false pe ora.
Regleaza pragurile din `config.py` (sau variabilele de mediu).

## Verificare rapida (mod mock)
1. `MOCK_CYCLE=40 COOLDOWN=6 python demo_app.py --mock`
2. deschide http://127.0.0.1:8081 si asteapta ~20 s: apare modalul cu clipul de 3 s;
3. apasa un verdict si verifica:

       ls alerts/ ; cat alerts/<id>/meta.json

   in `meta.json` trebuie sa apara `"verdict": "confirmed"` sau `"false_alarm"`.
4. Opreste camera (sau pune o sursa invalida) si reincarca: bara arata
   "camera: deconectată" cu mesajul de eroare, iar pagina si detecția isi revin
   automat cand sursa revine.

## De retinut
- Modelele VideoMAE pre-antrenate au licenta necomerciala: verific-o inainte de folosire reala.
- Filmeaza doar oameni care sunt de acord. Alertele le confirma un om.
- `client.py` nu mai scrie `.mp4` (mp4v nu se reda in browser); incidentele merg in
  `alerts/<id>/` ca in `demo_app.py`.
- `server.py` si formatul cererii catre `/predict` au ramas neschimbate.
