#!/bin/bash
#SBATCH --gres=gpu:1
#SBATCH --cpus-per-task=4
#SBATCH --mem=16G
#SBATCH --time=0:30:00
#SBATCH --output=bench_%j.log
#SBATCH --error=bench_%j.err
source ~/hackstage/.venv/bin/activate
cd ~/hackstage
export API_TOKEN=test-token
echo "=== Running bench.py ==="
echo "Device: $(python -c 'import torch; print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"CPU\")')"
python bench.py xclip 2>&1
echo "=== DONE ==="
