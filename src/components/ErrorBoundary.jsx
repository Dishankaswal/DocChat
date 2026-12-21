import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="loading-screen" role="alert">
        <h1>Something went wrong</h1>
        <p>Your documents and chats are safe. Reload to continue.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload DocChat
        </button>
      </div>
    );
  }
}
