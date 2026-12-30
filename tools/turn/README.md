# Optional TURN for direct peer connections

The default Hosted connection uses the room Worker and needs no TURN relay.
A private coturn service can still support WebRTC on networks where a direct
connection fails. Keep reusable credentials outside the client. Only configure
BHATBALL_ICE_URL with a service that supplies short-lived ICE credentials.
Rotate any password previously included in public files at the relay itself.
