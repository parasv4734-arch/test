import os
import sys
import subprocess
import time
import uvicorn

def kill_process_on_port(port):
    try:
        if os.name == 'nt':  # Windows
            output = subprocess.check_output("netstat -ano -p tcp", shell=True).decode('utf-8', errors='ignore')
            killed = False
            for line in output.splitlines():
                if f":{port}" in line and "LISTENING" in line:
                    parts = line.strip().split()
                    if len(parts) >= 5:
                        pid = parts[-1]
                        print(f"Port {port} is occupied by PID {pid}. Killing it...")
                        subprocess.run(f"taskkill /F /PID {pid}", shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        killed = True
            if killed:
                time.sleep(1.0)
                return True
        else:  # Unix/macOS
            try:
                pid = subprocess.check_output(f"lsof -t -i:{port}", shell=True).decode().strip()
                if pid:
                    print(f"Port {port} is occupied by PID {pid}. Killing it...")
                    subprocess.run(f"kill -9 {pid}", shell=True)
                    time.sleep(1.0)
                    return True
            except subprocess.CalledProcessError:
                pass
    except Exception as e:
        print(f"Warning: Error checking/killing process on port {port}: {e}")
    return False

if __name__ == "__main__":
    print("Checking for existing processes on port 8000...")
    kill_process_on_port(8000)
    print("Starting uvicorn server...")
    
    # Run uvicorn server with autoreload enabled
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True, app_dir="backend")
