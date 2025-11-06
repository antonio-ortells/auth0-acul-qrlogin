import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Login } from '@auth0/auth0-acul-js';
import jsqr from 'jsqr';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  standalone: false,
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  @ViewChild('videoElement') videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasElement') canvasRef!: ElementRef<HTMLCanvasElement>;

  status: string = '⏳ Initializing camera and scanner...';
  private stream: MediaStream | null = null;
  private scanning: boolean = false;
  private submitAttempted: boolean = false;
  private animationFrameId: number = 0;

  loginManager = new Login();

  ngOnInit(): void {
    // Defer startScanning until view is initialized
    setTimeout(() => this.startScanning(), 0);
  }

  ngOnDestroy(): void {
    this.stopCamera();
    cancelAnimationFrame(this.animationFrameId);
  }
  // --- Utility Functions ---

  /**
   * Safely decodes the JWT payload on the client side.
   */
  private decodeJwtPayload(token: string): { email?: string, sub?: string } | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;

      let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) base64 += '=';

      const jsonPayload = decodeURIComponent(
        atob(base64).split('').map(c => 
          '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
        ).join('')
      );
      return JSON.parse(jsonPayload);
    } catch (e) {
      console.error("JWT decoding error:", e);
      return null;
    }
  }

  // --- Camera/Scanning Logic ---

  private startScanning(): void {
    if (this.submitAttempted) return;
    
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then((cameraStream) => {
        this.stream = cameraStream;
        if (this.videoRef.nativeElement) {
          this.videoRef.nativeElement.srcObject = cameraStream;
          this.videoRef.nativeElement.play();
        }
        this.status = 'Scanning... Hold the JWT QR code steady.';
        this.scanning = true;
        this.tick();
      })
      .catch((err) => {
        this.status = `🚫 Error: Could not access camera. ${err.name || 'Check permissions and reload.'}`;
        this.scanning = false;
      });
  }

  private stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.scanning = false;
  }

  private async processToken(jwtToken: string): Promise<void> {
    if (this.submitAttempted) return;
    this.submitAttempted = true;
    this.stopCamera();

    const claims = this.decodeJwtPayload(jwtToken);
    const username = claims?.email;
    
    if (!claims || !username) {
      this.status = '❌ Error: Invalid JWT or missing "email" claim. Please refresh.';
      return;
    }

    this.status = `✨ Token Found! Logging in as ${username}...`;
    
    try {
      // 1. Submit via ACUL SDK
      this.loginManager.login({ username: username, password: jwtToken });

      // 2. On success, ACUL handles the redirect.
      this.status = '✅ Login complete. Redirecting...';

    } catch (error: any) {
      console.error("ACUL Login Error:", error);
      const displayError = error.error_description || error.error || 'Login failed due to an unknown error.';
      
      this.status = `❌ Login Error: ${displayError}. Please refresh and try again.`;
      this.submitAttempted = false; 
      setTimeout(() => this.startScanning(), 3000); // Restart scanning after a delay
    }
  }

  private tick = () => {
    if (!this.scanning || this.submitAttempted) {
        this.animationFrameId = 0;
        return;
    }
    
    const video = this.videoRef.nativeElement;
    const canvasElement = this.canvasRef.nativeElement;
    const ctx = canvasElement.getContext('2d');
    
    if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
      canvasElement.height = video.videoHeight;
      canvasElement.width = video.videoWidth;
      
      ctx.drawImage(video, 0, 0, canvasElement.width, canvasElement.height);
      const imageData = ctx.getImageData(0, 0, canvasElement.width, canvasElement.height);
      
      const code = jsqr(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
      });

      if (code) {
        this.processToken(code.data);
        return;
      }
    }
    
    this.animationFrameId = requestAnimationFrame(this.tick);
  };
}
