"""Fine-tuning VideoMAE. Structura: data/{train,val}/{Fight,NonFight,Mosh}/*.avi|mp4"""
import random
from pathlib import Path
import cv2, numpy as np, torch
from torch.utils.data import Dataset, DataLoader
from transformers import VideoMAEForVideoClassification, VideoMAEImageProcessor

BASE = "MCG-NJU/videomae-base-finetuned-kinetics"
EPOCHS, BATCH, LR = 10, 4, 3e-5
proc = VideoMAEImageProcessor.from_pretrained(BASE)
CLASSES = sorted(p.name for p in Path("data/train").iterdir() if p.is_dir())

class Videos(Dataset):
    def __init__(self, split, train):
        self.train = train
        self.items = [(f, i) for i, c in enumerate(CLASSES)
                      for f in Path("data", split, c).glob("*")
                      if f.suffix.lower() in {".avi", ".mp4", ".mov"}]
    def __len__(self):
        return len(self.items)
    def __getitem__(self, k):
        path, label = self.items[k]
        cap, frames = cv2.VideoCapture(str(path)), []
        while True:
            ok, f = cap.read()
            if not ok: break
            frames.append(cv2.cvtColor(cv2.resize(f, (224, 224)), cv2.COLOR_BGR2RGB))
        cap.release()
        if not frames:
            raise RuntimeError(f"Video ilizibil: {path}")
        # fereastra de ~3 s (90 cadre la 30 fps), ca in live
        n = min(90, len(frames))
        start = random.randint(0, len(frames) - n) if self.train else (len(frames) - n) // 2
        idx = np.linspace(start, start + n - 1, 16).astype(int)
        clip = [frames[i] for i in idx]
        if self.train and random.random() < 0.5:
            clip = [np.fliplr(f).copy() for f in clip]
        return proc(clip, return_tensors="pt").pixel_values[0], label

def main():
    device = "cuda"
    tr, va = Videos("train", True), Videos("val", False)
    model = VideoMAEForVideoClassification.from_pretrained(
        BASE, num_labels=len(CLASSES), ignore_mismatched_sizes=True,
        id2label=dict(enumerate(CLASSES)),
        label2id={c: i for i, c in enumerate(CLASSES)}).to(device)
    counts = np.bincount([y for _, y in tr.items], minlength=len(CLASSES))
    weights = torch.tensor(len(tr) / (len(CLASSES) * counts), dtype=torch.float32).to(device)
    loss_fn = torch.nn.CrossEntropyLoss(weight=weights)
    opt = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=0.05)
    scaler = torch.amp.GradScaler("cuda")
    dl_tr = DataLoader(tr, BATCH, shuffle=True, num_workers=6)
    dl_va = DataLoader(va, BATCH, num_workers=6)
    best = 0
    for epoch in range(EPOCHS):
        model.train()
        for x, y in dl_tr:
            opt.zero_grad()
            with torch.autocast("cuda"):
                loss = loss_fn(model(pixel_values=x.to(device)).logits, y.to(device))
            scaler.scale(loss).backward()
            scaler.step(opt); scaler.update()
        model.eval()
        cm = np.zeros((len(CLASSES), len(CLASSES)), int)
        with torch.no_grad():
            for x, y in dl_va:
                pred = model(pixel_values=x.to(device)).logits.argmax(1).cpu()
                for t, p in zip(y, pred): cm[t, p] += 1
        recall = cm.diagonal() / cm.sum(1).clip(1)
        print(f"epoca {epoch+1} recall={dict(zip(CLASSES, recall.round(3)))}\n{cm}", flush=True)
        if recall.mean() > best:
            best = recall.mean()
            model.save_pretrained("model"); proc.save_pretrained("model")

if __name__ == "__main__":
    main()
