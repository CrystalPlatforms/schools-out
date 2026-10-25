import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut
} from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db } from '../config.js';

class AuthService {
  constructor() {
    this.user = null;
    this.userProfile = null;

    // Listen for auth state changes
    onAuthStateChanged(auth, async (user) => {
      this.user = user;
      if (user) {
        try {
          await this.loadUserProfile();
        } catch (error) {
          console.error('Error loading user profile:', error);
          // If profile doesn't exist, create it
          if (error.code === 'permission-denied') {
            await this.createUserProfile(user.email);
          }
        }
      } else {
        this.userProfile = null;
      }
    });
  }

  async loadUserProfile() {
    if (this.isLocalGuest()) return this.userProfile;
    if (!this.user) throw new Error('No user logged in');

    const docRef = doc(db, 'users', this.user.uid);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      // Create profile if it doesn't exist
      await this.createUserProfile(this.user.email);
      return this.loadUserProfile();
    }

    this.userProfile = docSnap.data();
    return this.userProfile;
  }

  async createUserProfile(email) {
    if (!this.user) throw new Error('No user logged in');

    // Guest users are anonymous and have no email - generate a nickname instead
    const isGuest = this.user.isAnonymous;
    const username = isGuest
      ? `Guest-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
      : email.split('@')[0]; // Default username from email
    const userData = {
      username,
      coins: 0,
      createdAt: serverTimestamp(),
      purchases: [],
      email: isGuest ? null : email
    };

    await setDoc(doc(db, 'users', this.user.uid), userData);
    this.userProfile = userData;
    return userData;
  }

  async signUp(email, password, username) {
    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);

      // Create user profile with provided username
      const userData = {
        username: username || email.split('@')[0], // Use provided username or default to email
        coins: 0,
        createdAt: serverTimestamp(),
        purchases: [],
        email: email
      };

      // Set the user profile
      await setDoc(doc(db, 'users', credential.user.uid), userData);
      this.userProfile = userData;
      this.user = credential.user;

      return {
        user: credential.user,
        profile: userData
      };
    } catch (error) {
      console.error('Sign up error:', error);
      // Clean up if profile creation fails
      if (this.user) {
        await this.user.delete();
        this.user = null;
        this.userProfile = null;
      }
      throw error;
    }
  }

  async signIn(email, password) {
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      return credential.user;
    } catch (error) {
      console.error('Sign in error:', error);
      throw error;
    }
  }

  async signInAsGuest() {
    // Local guest - no Firebase involved, profile lives only in this session
    this.user = {
      uid: 'local-guest',
      email: null,
      isAnonymous: true,
      isLocalGuest: true
    };
    this.userProfile = {
      username: 'Guest',
      coins: 0,
      createdAt: null,
      purchases: [],
      email: null
    };
    return this.user;
  }

  isLocalGuest() {
    return !!this.user && this.user.isLocalGuest === true;
  }

  async sendPasswordResetEmail(email) {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      console.error('Send password reset email error:', error);
      throw error;
    }
  }

  async signOut() {
    try {
      await signOut(auth);
      this.user = null;
      this.userProfile = null;
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  }

  getCurrentUser() {
    return this.user;
  }

  isAuthenticated() {
    return !!this.user;
  }

  async updateUserProfile(updates) {
    if (!this.user) throw new Error('No user logged in');

    // Local guest has no Firestore document - update the profile in memory only
    if (this.isLocalGuest()) {
      this.userProfile = { ...this.userProfile, ...updates };
      return this.userProfile;
    }

    const docRef = doc(db, 'users', this.user.uid);
    await setDoc(docRef, updates, { merge: true });
    await this.loadUserProfile();
    return this.userProfile;
  }

  // Add a new helper method to check if user is fully registered
  isFullyRegistered() {
    return this.isAuthenticated() && !!this.userProfile;
  }
}

const authService = new AuthService();
export default authService; 