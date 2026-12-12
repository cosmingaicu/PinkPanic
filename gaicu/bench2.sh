#!/bin/bash
#SBATCH --gres=gpu:1
#SBATCH --partition=dgxa100
#SBATCH --cpus-per-task=4
#SBATCH --mem=16G
#SBATCH --time=0:20:00
#SBATCH --output=bench2_%j.log
source ~/hackstage/.venv/bin/activate
cd ~/hackstage
export API_TOKEN=test-token
echo "=== Starting ==="
echo "CUDA=$(python -c 'import torch; print(torch.cuda.is_available())')"
echo "GPU=$(python -c 'import torch; print(torch.cuda.get_device_name(0))')"
echo "TRANSFORMERS=$(python -c 'import transformers; print(transformers.__version__)')"
python bench.py xclip 2>&1
echo "=== Done ==="
