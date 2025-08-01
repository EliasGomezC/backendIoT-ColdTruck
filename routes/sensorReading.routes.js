const express = require('express');
const SensorReading = require('../models/SensorReading');
const Trip = require('../models/Trip');
const Alert = require('../models/Alert');
const axios = require("axios");


const router = express.Router();

router.get('/', async (_req, res) => {
    try {
        const readings = await SensorReading.find();
        res.json(readings);
    } catch (error) {
        console.error('GET /sensor_readings', error);
        res.status(500).json({ error: 'Error getting sensor readings' });
    }
});

router.post('/', async (req, res) => {
    try {
        const {
            tempReadingValue,
            humReadingValue,
            IDSensor,
            IDTrip
        } = req.body;

        const reading = new SensorReading({
            tempReadingValue,
            humReadingValue,
            IDSensor,
            IDTrip,
            dateTime: new Date()
        });

        await reading.save();

        if (IDTrip) {
            const trip = await Trip.findById(Number(IDTrip));
            if (trip) {
                let alertType = null;
                if (typeof tempReadingValue === 'number' && tempReadingValue > 30) {
                    alertType = 'High Temperature';
                } else if (typeof tempReadingValue === 'number' && tempReadingValue < 0) {
                    alertType = 'Low Temperature';
                }
                if (alertType) {
                    const alert = await Alert.findOne({ type: alertType });
                    if (alert) {
                        trip.alerts.push({
                            IDAlert: alert._id,
                            dateTime: new Date(),
                            temperature: tempReadingValue,
                            humidity: humReadingValue
                        });
                        await trip.save();
                    }
                }
            }
        }

        res.status(201).json(reading);
    } catch (error) {
        console.error('POST /sensor_readings', error);
        res.status(400).json({ error: 'Error saving sensor reading' });
    }
});

// 1. Buscar IDBox de un Sensor
const getActiveBox = async (IDSensor) => {
    try {
        console.log("Consultando Box para el Sensor:", IDSensor);  // Agrega esta línea
        const response = await axios.get(`http://localhost:5000/api/sensor_box/sensor/${IDSensor}/active-box`);
        return response.data.IDBox; // Devuelve el IDBox
    } catch (error) {
        console.error("Error al obtener IDBox del sensor:", error);
        return null;
    }
};


// 2. Buscar IDTrip de un Box
const getIDTrip = async (IDBox) => {
    try {
        const response = await axios.get(`http://localhost:5000/api/sensor_box/trip/${IDBox}`);
        return response.data.IDTrip; // Devuelve el IDTrip
    } catch (error) {
        console.error("Error al obtener IDTrip del Box:", error);
        return null;
    }
};

// 3. Crear una lectura del sensor
router.post("/insert", async (req, res) => {
  try {
    const { IDSensor, tempReadingValue, humReadingValue } = req.body;

    if (!IDSensor || !tempReadingValue || !humReadingValue) {
      return res.status(400).json({ error: "Se requieren IDSensor, tempReadingValue y humReadingValue." });
    }

    // Obtener el IDBox del sensor
    const IDBox = await getActiveBox(IDSensor);
    console.log("IDBox obtenido:", IDBox);  // Agregar este log

    if (!IDBox) {
      return res.status(404).json({ error: "No se encontró un Box activo para este sensor." });
    }

    // Obtener el IDTrip del Box
    const IDTrip = await getIDTrip(IDBox);
    if (!IDTrip) {
      return res.status(404).json({ error: "No se encontró un Trip asociado al Box." });
    }

    // Crear la lectura del sensor
    const newReading = new SensorReading({
      tempReadingValue,
      humReadingValue,
      IDSensor,
      IDTrip,
      dateTime: new Date(),
    });

    // Guardar la lectura del sensor
    await newReading.save();

    // Respuesta con la nueva lectura
    res.status(201).json(newReading);
  } catch (error) {
    console.error("Error al guardar la lectura del sensor:", error);
    res.status(500).json({ error: "Error al guardar la lectura del sensor." });
  }
});


module.exports = router;