import jwt from 'jsonwebtoken';
import UserEmail from '../models/userDetailsModel.js';

const verifyToken = async (req, res, next) => {

  try {

    // Get Authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        message: 'Missing Token'
      });
    }

    // Expected format:
    // Authorization: Bearer <token>
    const parts = authHeader.split(' ');

    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return res.status(401).json({
        message: 'Invalid Authorization format'
      });
    }

    // Verify JWT
    const token = parts[1];

    const decoded = jwt.verify(
      token,
      process.env.SECRET_KEY
    );

    // Find user
    const user = await UserEmail.findOne({
      _id: decoded.id
    });

    if (!user) {
      return res.status(404).json({
        message: 'User Not Found'
      });
    }

    // Store user in request
    req.user = user;

    // Continue to controller
    next();

  } catch (error) {

    console.error('JWT verification error:', error);

    return res.status(403).json({
      message: 'Invalid or expired token'
    });
  }
};

export default verifyToken;


// Optional token verification for guest and logged-in checkout
export const optionalVerifyToken = async (req, res, next) => {

  try {

    const authHeader = req.headers.authorization;

    // No token means guest checkout
    if (!authHeader) {
      return next();
    }

    const parts = authHeader.split(' ');

    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return res.status(401).json({
        success: false,
        message: 'Invalid Authorization format.'
      });
    }

    const decoded = jwt.verify(
      parts[1],
      process.env.SECRET_KEY
    );

    const user = await UserEmail.findById(decoded.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    req.user = user;

    next();

  } catch (error) {

    console.error('Optional JWT verification error:', error);

    return res.status(403).json({
      success: false,
      message: 'Invalid or expired token.'
    });
  }
};


export const authorizeRoles = (...allowedRoles) => {

  return (req, res, next) => {

    if (!req.user) {
      return res.status(401).json({
        message: 'Authentication required. Please log in.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access denied. Required role: ${allowedRoles.join(', ')}.`
      });
    }

    next();
  };
};