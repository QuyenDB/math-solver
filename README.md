# math-solver
(Make sure to be in app.py terminal first)
1. Create a Python 3.10 environment, activate and run pip install -r requirements.txt to the environment.
2. Clone UniMERNet and download unimernet_small model. 
   1. git clone https://github.com/opendatalab/UniMERNet.git
   2. cd UniMERNet/models 
   3. git lfs install
   4. git clone https://huggingface.co/wanderkid/unimernet_small
3. Go to UniMERNET/configs/demo.yaml
   1. Change model_name and tonkenizer_config pathway to YOUR ..UniMERNet\models\unimernet_small pathway
   2. Change pretrained to YOUR ..UniMERNet\models\unimernet_small\unimernet_small.pth pathway
4. Go to .env file, and change UNIMERNET_CONFIG to your UniMERNET/configs/demo.yaml pathway
5. Run python app.py with the environment on, then open index.html.
